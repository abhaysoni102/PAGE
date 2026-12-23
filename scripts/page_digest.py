#!/usr/bin/env python3
"""
PAGE — local email digest.

Reads a PAGE data file on this machine and emails you what is due. Runs on
your own laptop against your own SMTP account, so it costs nothing, needs no
server, and no data leaves the machine except the email you send yourself.

This is the right shape for PAGE: your records already live on this laptop, so
the thing that reads them should too. Nothing in the cloud is involved.

WHICH FILE
    Point it at the file PAGE writes through to:
        Settings -> Keep a live copy on disk -> Choose a file
    Any downloaded backup works too. Three formats are understood:
      * plain backup          {"format": "page.backup.v1", ...}
      * sealed vault file     {"__page_vault": 1, ...}     needs --passphrase
      * encrypted backup      {"format": "page.encrypted.v1", ...}  same

USAGE
    python page_digest.py --file "C:/Users/you/OneDrive/page-data.json" --dry-run
    python page_digest.py --file ... --to you@gmail.com \
        --smtp smtp.gmail.com --port 465 --user you@gmail.com

    The password comes from the PAGE_SMTP_PASSWORD environment variable, never
    from the command line, so it does not end up in your shell history.

DEPENDENCIES
    Only the standard library, unless the file is encrypted, which needs:
        pip install cryptography
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import json
import os
import smtplib
import ssl
import sys
from email.message import EmailMessage
from pathlib import Path

LIVE_STATUSES = {"open", "active", "blocked"}


# --------------------------------------------------------------------------
# Reading the file
# --------------------------------------------------------------------------

def decrypt(envelope: dict, passphrase: str) -> dict:
    """
    Undo PAGE's AES-256-GCM encryption.

    Mirrors src/core/crypto.ts exactly: PBKDF2-HMAC-SHA256 over the stored salt
    and iteration count, then AES-GCM with the stored IV. WebCrypto appends the
    16-byte authentication tag to the ciphertext, which is also what Python's
    AESGCM.decrypt expects, so the bytes need no rearranging.
    """
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError:
        sys.exit("This file is encrypted. Install the library first:  pip install cryptography")

    salt = base64.b64decode(envelope["salt"])
    iv = base64.b64decode(envelope["iv"])
    ciphertext = base64.b64decode(envelope["ciphertext"])
    iterations = int(envelope.get("iterations", 310_000))

    key = hashlib.pbkdf2_hmac("sha256", passphrase.encode("utf-8"), salt, iterations, dklen=32)
    try:
        plaintext = AESGCM(key).decrypt(iv, ciphertext, None)
    except Exception:
        sys.exit("Wrong passphrase, or the file has been altered.")
    return json.loads(plaintext)


def load_database(path: Path, passphrase: str | None) -> dict:
    if not path.exists():
        sys.exit(f"No file at {path}")

    raw = json.loads(path.read_text(encoding="utf-8"))

    # A sealed vault file, written by write-through while encryption is on.
    if raw.get("__page_vault") == 1:
        if not passphrase:
            sys.exit("That file is encrypted. Pass --passphrase, or set PAGE_PASSPHRASE.")
        return decrypt(raw, passphrase)

    # A backup you gave a passphrase to at download time.
    if raw.get("format") == "page.encrypted.v1":
        if not passphrase:
            sys.exit("That backup is encrypted. Pass --passphrase, or set PAGE_PASSPHRASE.")
        inner = decrypt(raw, passphrase)
        return inner.get("data", inner)

    # A plain backup, or the bare database.
    return raw.get("data", raw)


# --------------------------------------------------------------------------
# Working out what to say
# --------------------------------------------------------------------------

def days_until(date_str: str, today: dt.date) -> int:
    return (dt.date.fromisoformat(date_str) - today).days


def build_digest(db: dict, horizon: int | None = None) -> tuple[str, str]:
    today = dt.date.today()
    settings = db.get("settings") or {}
    horizon = horizon if horizon is not None else int(settings.get("horizonDays", 7))

    live = [
        d for d in db.get("deadlines", [])
        if not d.get("archived") and d.get("status") in LIVE_STATUSES
    ]

    overdue, soon = [], []
    for d in live:
        if not d.get("due"):
            continue
        n = days_until(d["due"], today)
        (overdue if n < 0 else soon if n <= horizon else []).append(d)

    overdue.sort(key=lambda d: d["due"])
    soon.sort(key=lambda d: d["due"])

    steps = []
    for plan in db.get("plans", []):
        if plan.get("archived") or plan.get("status") != "active":
            continue
        for step in plan.get("steps", []):
            if step.get("done") or not step.get("due"):
                continue
            if days_until(step["due"], today) <= horizon:
                steps.append((step["due"], step.get("title", ""), plan.get("title", "")))
    steps.sort()

    # Lessons worth re-reading, newest first.
    lessons = sorted(
        (e for e in db.get("executions", [])
         if not e.get("archived") and (e.get("nextTime") or "").strip()),
        key=lambda e: e.get("date", ""),
        reverse=True,
    )[:3]

    lines: list[str] = []
    if overdue:
        lines.append(f"PAST DUE ({len(overdue)})")
        for d in overdue:
            lines.append(f"  - {d.get('title', 'Untitled')}  ({-days_until(d['due'], today)}d late)")
        lines.append("")
    if soon:
        lines.append(f"DUE WITHIN {horizon} DAYS ({len(soon)})")
        for d in soon:
            n = days_until(d["due"], today)
            when = "today" if n == 0 else "tomorrow" if n == 1 else f"in {n}d"
            lines.append(f"  - {d.get('title', 'Untitled')}  ({when})")
        lines.append("")
    if steps:
        lines.append(f"OPEN PLAN STEPS ({len(steps)})")
        for due, title, plan_title in steps[:12]:
            lines.append(f"  - {title}  [{plan_title}]  {due}")
        lines.append("")
    if lessons:
        lines.append("WORTH REMEMBERING")
        for e in lessons:
            lines.append(f"  - {e['nextTime'].strip()}")
        lines.append("")

    if not (overdue or soon or steps):
        lines.append("Nothing overdue and nothing due soon.")
        lines.append("")

    # The subject is what you see on a phone before opening anything, so it
    # reports the most urgent thing there is — including steps, which are often
    # the only item on a quiet week.
    if overdue:
        subject = f"PAGE - {len(overdue)} past due"
    elif soon:
        subject = f"PAGE - {len(soon)} due within {horizon} days"
    elif steps:
        subject = f"PAGE - {len(steps)} step{'' if len(steps) == 1 else 's'} to do"
    else:
        subject = "PAGE - all clear"
    lines.append(f"-- generated {today.isoformat()} on this machine")
    return subject, "\n".join(lines)


# --------------------------------------------------------------------------
# Sending
# --------------------------------------------------------------------------

def send(subject: str, body: str, to: str, smtp: str, port: int, user: str, password: str) -> None:
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = user
    message["To"] = to
    message.set_content(body)

    context = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(smtp, port, context=context) as server:
            server.login(user, password)
            server.send_message(message)
    else:
        with smtplib.SMTP(smtp, port) as server:
            server.starttls(context=context)
            server.login(user, password)
            server.send_message(message)


def main() -> None:
    parser = argparse.ArgumentParser(description="Email yourself a PAGE digest.")
    parser.add_argument("--file", required=True, help="Path to the PAGE data or backup file")
    parser.add_argument("--passphrase", default=os.environ.get("PAGE_PASSPHRASE"),
                        help="Only if the file is encrypted. Prefer the PAGE_PASSPHRASE variable.")
    parser.add_argument("--horizon", type=int, default=None, help="Days ahead to treat as soon")
    parser.add_argument("--dry-run", action="store_true", help="Print the digest instead of sending")
    parser.add_argument("--quiet-when-clear", action="store_true",
                        help="Send nothing when there is nothing due")
    parser.add_argument("--to"); parser.add_argument("--smtp")
    parser.add_argument("--port", type=int, default=465); parser.add_argument("--user")
    args = parser.parse_args()

    db = load_database(Path(args.file), args.passphrase)
    subject, body = build_digest(db, args.horizon)

    if args.quiet_when_clear and subject.endswith("all clear"):
        return

    if args.dry_run:
        print(f"Subject: {subject}\n\n{body}")
        return

    missing = [n for n, v in (("--to", args.to), ("--smtp", args.smtp), ("--user", args.user)) if not v]
    if missing:
        sys.exit("Need " + ", ".join(missing) + " to send. Use --dry-run to preview.")

    password = os.environ.get("PAGE_SMTP_PASSWORD")
    if not password:
        sys.exit("Set PAGE_SMTP_PASSWORD to your app password before sending.")

    send(subject, body, args.to, args.smtp, args.port, args.user, password)
    print(f"Sent: {subject}")


if __name__ == "__main__":
    main()
