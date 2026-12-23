# PAGE — Plan and Act for Global Elevation

A local-first workspace for deadlines, strategy, plans and execution. It runs
entirely in your browser, stores everything on your own machine, and deploys to
GitHub Pages as static files.

---

## What it does

Four kinds of record, and any one can link to any other.

**Deadlines** nest up to five levels. A parent's progress is *calculated* from
its children and from linked plans — never typed in — so a milestone cannot
claim to be nearly done while the work beneath it is untouched. Each one is
judged against pace rather than against the date: a deadline three months out
with nothing done is flagged while it can still be fixed, which a date-sorted
list never does.

**Strategy** is three prose fields — diagnosis, guiding policy, coherent
actions — plus measures split into *lead* (activity you control) and *lag* (the
outcome itself). The two are reported separately and never averaged. The
mismatch is the signal: plenty of activity with no movement in the outcome
means the bet is wrong, and that is worth knowing early.

**Plans** are allowed to be partial. Lay out the next two weeks of a six-month
deadline and extend later. Steps can carry dates and estimates; completed steps
drive the progress of whatever deadline the plan is linked to.

**Execution** records are structured as an After-Action Review: what you
expected, what happened, why they differed, what changes next time. Writing the
expectation down *before* the outcome is the point — it is the only way to find
out whether your judgement is any good.

**Review** collects every "what will you do differently" answer into one
column. This is the most useful page in the app and the cheapest to build: the
lessons are already written, they were just scattered.

**Home** is a status board. Anything on pace appears without colour. A coloured
pixel anywhere on the screen means something needs attention.

---

## Running it locally

Requires Node 18 or newer.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build into dist/
npm run preview  # serve the production build
```

---

## Deploying to GitHub Pages

### The automatic route (recommended)

1. Push this repository to GitHub.
2. In the repo: **Settings → Pages → Build and deployment → Source:
   "GitHub Actions"**.
3. Push to `main`. `.github/workflows/deploy.yml` builds and publishes it.

The workflow sets `PAGE_BASE` to `/<repo-name>/` automatically. If you use a
custom domain, or the repo is named `<your-username>.github.io`, change that
line in the workflow to `/`.

### The manual route

```bash
PAGE_BASE=/your-repo-name/ npm run build
```

Then publish `dist/` however you like — Pages from a `docs/` folder, Netlify,
Cloudflare Pages, or a plain static host. There is no server component, so
anywhere that serves files will do.

---

## Running it on Windows as a desktop app

PAGE installs as a real Windows app — its own window with no browser chrome, an
icon in the Start menu and taskbar, and full offline operation. There is no
`.exe` to build and no Electron bundle; it uses the installed-web-app support
already in Edge and Chrome.

### Route 1 — install from your deployed site (recommended)

1. Deploy once, as described above. You get a URL like
   `https://<you>.github.io/page/`.
2. Open it in **Edge** or **Chrome** on Windows.
3. Install it:
   - **Edge:** `⋯` menu → Apps → *Install this site as an app*
   - **Chrome:** the install icon in the address bar, or `⋮` → Cast, save and
     share → *Install page as app*
4. It appears in the Start menu. Pin it to the taskbar if you want.

After the first load it works with the network off — the service worker caches
the app, and your data was never on the network to begin with.

### Route 2 — run it entirely locally, no deployment

If you would rather nothing be on the internet at all:

```powershell
# Install Node.js from https://nodejs.org (LTS), then in the project folder:
npm install
npm run build
npx serve dist          # or: npx http-server dist -p 5173
```

Open `http://localhost:5173`. Installed-app support and offline caching both
work on `localhost`, so you can install it from there too.

To have it start without typing anything, make a shortcut whose target is:

```
cmd /c "cd /d C:\path\to\page && npx serve dist"
```

### Route 3 — for changing the code

```powershell
npm install
npm run dev
```

Opens on `http://localhost:5173` with hot reload. This is the one to use while
editing; the other two are for daily use.

### One thing to watch: data is per-origin

Browser storage is scoped to the exact origin, so these are **separate
databases** holding separate data:

| Where you opened it | Shares data with |
|---|---|
| `https://<you>.github.io/page/` | the app installed from that URL |
| `http://localhost:5173` | any other tab on that exact port |
| A different browser | nothing |

Pick one and stay with it. To move between them, use Download backup on one and
Restore from file on the other. This is a property of how browsers isolate
storage, not something PAGE chooses.

### What will not work

Double-clicking `dist/index.html` to open it from disk. Browsers block ES
modules over the `file://` protocol, so the page loads blank. Use any of the
three routes above instead — all of them serve it over HTTP, which is all that
is needed.

---

## Where your data is

In **IndexedDB, in your browser, on your machine.** Nothing is transmitted
anywhere, because there is nothing to transmit it to. That is the main reason
PAGE is static rather than a cloud app. A service worker (`public/sw.js`,
written by hand and short enough to read) caches the app shell so it opens with
no network at all.

The consequence is worth stating plainly: **clearing site data for this origin
deletes everything.** Settings offers three ways to guard against that.

| Route | What it does | Where it works |
|---|---|---|
| Download backup | One JSON file with everything. Optional AES-256-GCM encryption behind a passphrase (PBKDF2-SHA256, 310,000 iterations). | Everywhere |
| Link a file on disk | PAGE writes through to a real file on every change. Put that file in OneDrive, Dropbox or iCloud and you have a continuously updated copy that follows you. | Chrome, Edge, Opera |
| Restore from file | Reads every format back — plain, passphrase-encrypted, or a live vault file — decrypting when needed. | Everywhere |

**A backup is a complete restore, not just the records.** Exporting from one
browser and importing into a fresh one on another machine reproduces the state
exactly: every deadline, plan, step, execution and link, plus your settings —
theme, week start, horizon, auto-lock. This is verified rather than assumed;
the app opens on the other side already configured the way you left it.

**With encryption on, the linked file is written sealed.** That makes it safe
to put in a synced folder: the sync provider stores ciphertext, and so does
anyone who finds the file. Restoring it asks for the same passphrase.

Settings shows when the last backup was taken. If it has been more than a month
and no linked file is keeping a continuous copy, Home says so once — and says
nothing at all otherwise.

A backup is plain JSON. You can read it, diff it, or process it with the
`scripts/digest.mjs` script. Nothing about the format is proprietary.

---

## Encryption and what "private" means here

### Is a deployed site public?

Yes, the **site** is. GitHub's own documentation is explicit: Pages sites are
publicly available on the internet even when the repository behind them is
private. Making the site itself private requires access control, which is a
GitHub Enterprise Cloud feature; on Free, Pro and Team the site is public.
On the Free plan the repository must be public as well — Pages will not serve
from a private repo.

**Your records are not affected by any of this.** What gets deployed is the
application: HTML, CSS and JavaScript. Your deadlines live in IndexedDB in your
browser and are never uploaded, because there is nowhere to upload them to.
Anyone who opens your URL gets an empty copy of the app with their own empty
database. This is not a setting that can be misconfigured; it is a consequence
of there being no server.

The one way to break that: the optional digest workflow in
`.github/workflows/digest.yml` asks you to commit an export to the repository.
On a public repo that would publish your data. The file says so at the top.
Do not enable it on a public repo.

### How much space it actually uses

A realistic decade of heavy use — 720 deadlines, 120 plans with 960 steps,
2,080 execution reviews each with four written answers, 2,200 links — comes to
about **3.2 MB** of JSON. Twenty-five years comes to under 8 MB.

For scale, Chromium browsers allow a single origin up to 60% of the total disk
and the browser as a whole up to 80%; Firefox allows the smaller of 10% of the
disk or 10 GiB. On a typical laptop that is tens of gigabytes. PAGE will not
come close, and text does not compress into a problem: there are no images,
attachments or binaries anywhere in the data model.

Settings → Your data shows the live figure, the quota your browser granted, and
whether the storage is protected from eviction. Browsers may clear "best
effort" storage when a disk runs short; persistent storage is never cleared
without you asking. PAGE requests that protection on startup — Chrome usually
grants it once a site has been used a little or installed as an app, Firefox
prompts. If it has not been granted, the panel offers a button to ask again.

One browser-specific note: Safari clears script-written storage after seven
days without a visit. That eviction does not apply to a site installed to the
home screen, which is another reason to install rather than live in a tab.

### Encryption at rest

Settings → Protecting it → **Turn on encryption**.

With it on, what sits in IndexedDB is AES-256-GCM ciphertext. The key is
derived from your passphrase with PBKDF2-SHA256 at 310,000 iterations, held in
memory only for as long as the tab is open, and never written anywhere. Opening
the browser's developer tools shows base64, not your deadlines.

| | |
|---|---|
| Protects against | Someone with access to the machine, the browser profile, or a copied IndexedDB folder |
| Does not protect against | A device already unlocked and open in front of someone |
| Recovery if forgotten | **None.** By design — anything that could recover it could be used against you |

Because there is no recovery, the UI will not let you enable it until you have
downloaded a backup. Keep that file somewhere you will find it.

Auto-lock is on by default at 15 minutes of no typing or clicking; "Lock now"
in the sidebar locks immediately.

### Why there is no login screen

A login screen on a static site is decoration. The check would run in
JavaScript that the viewer controls, so it can be stepped over in a debugger,
and the data would sit in plain view underneath it regardless. With no server
to authenticate against, the only honest protection is making the stored bytes
unreadable without a secret that is never stored — which is what the encryption
above does.

### Still your operating system's job

Encryption in PAGE protects PAGE. On Windows, turn on BitLocker and use a login
password; those protect everything on the machine, including your backup files,
which are only encrypted if you give them a passphrase at download time.

---

## Reminders

Deliberately quiet. Three options, in the order they are worth using.

**1. Calendar export (recommended).** The Calendar page exports a standard
RFC 5545 `.ics` file with optional alarms. Import it into Google Calendar,
Outlook or Apple Calendar and *that* app does the reminding, on the device you
actually carry. Costs nothing, needs no account. Re-importing updates the
entries rather than duplicating them, because each event's UID is derived from
the record id.

**2. Browser notifications.** At most one per day, only for deadlines due today
or already past. Off by default. A tool that notifies you about next week
teaches you to dismiss it, after which it cannot notify you about anything.

**3. Email digest, from your own laptop.** The best option if you already have
a working mail setup, and the one to prefer: `scripts/page_digest.py`.

Your records are on this machine. A script on the same machine can read them
and email you — no server, no account, no monthly limit, nothing leaving the
laptop but the mail you send yourself.

```bash
# Preview it first, sending nothing
python scripts/page_digest.py --file "C:/Users/you/OneDrive/page-data.json" --dry-run

# Then for real
set PAGE_SMTP_PASSWORD=your-app-password
python scripts/page_digest.py --file "C:/Users/you/OneDrive/page-data.json" ^
    --to you@gmail.com --smtp smtp.gmail.com --port 465 --user you@gmail.com
```

Point `--file` at the file PAGE writes through to (Settings → Keep a live copy
on disk). It reads all three formats — plain, sealed vault, encrypted backup.
For an encrypted one, set `PAGE_PASSPHRASE`; the decryption mirrors
`src/core/crypto.ts` exactly and is verified against files the browser sealed.

The password is read from `PAGE_SMTP_PASSWORD` rather than an argument, so it
never lands in your shell history. `--quiet-when-clear` sends nothing when
there is nothing due, which is what makes a daily job tolerable.

To run it on a schedule, use Windows Task Scheduler:

```
Create Task → Triggers:  Daily, 07:00
            → Actions:   Program  python
                         Arguments  "C:\path\to\scripts\page_digest.py" --file "..." --to ... --quiet-when-clear
            → Settings:  tick "Run task as soon as possible after a scheduled start is missed"
```

Set `PAGE_SMTP_PASSWORD` as a user environment variable so the task inherits it.

**4. EmailJS from the browser.** Optional, configured in Settings, free tier is
200 messages a month. It only sends while PAGE is open, which means it tells
you about deadlines you are already looking at. Included for completeness; the
local script above is strictly better.

**5. GitHub Actions digest.** `.github/workflows/digest.yml` runs on a schedule
on GitHub's machines, but it can only see what is in the repository — so it
needs your data committed there. **Only sensible on a private repo**, which
needs a paid plan. Read the comment at the top of that file before enabling it.

A static site has no server, so nothing hosted can email you while the app is
closed. But your laptop is not a static site: option 3 closes that gap for
free, and option 1 covers you on your phone.

---

## The thought of the day

Home shows one entry per day from a curated corpus in
`src/data/wisdom.ts` — 55 entries covering planning, strategy, execution,
focus, decisions, measurement and persistence. It does not repeat until the
rest have been through.

Every entry names a source specific enough to check: a work, a venue, a date,
and a link where one exists. Entries are one of four kinds:

- `quote` — verbatim, short, attributed
- `practice` — a documented method stated in the app's own words, with a
  citation to where you can read the original
- `law` — an observed regularity (Parkinson, Brooks, Goodhart)
- `myth` — a widely repeated line that its supposed author never wrote

The `myth` entries exist on purpose. A motivation feed that repeats *"what gets
measured gets managed"* as Drucker, or *"a goal without a plan is just a wish"*
as Saint-Exupéry, is worse than no feed, because it quietly teaches you
something false. The corpus corrects those instead of passing them on.

Adding your own is one object in the array — the shape is documented at the top
of the file.

---

## How the code is arranged

Everything is split by purpose. No file does two jobs.

```
src/
  core/           Pure TypeScript. Zero React imports.
    types.ts        Every entity, the Database shape, the settings
    db.ts           IndexedDB persistence
    migrations.ts   Forward migration of stored data
    crypto.ts       AES-GCM encryption for backups
    backup.ts       Export, import, File System Access
    factories.ts    Constructors, so defaults live in one place
    time.ts         Calendar-day arithmetic that avoids timezone drift
    vault.ts        Passphrase lock — seal, unlock, change
    idle.ts         Auto-lock after inactivity
    offline.ts      Service worker registration
    ids.ts, seed.ts

  domain/         Pure TypeScript. The rules.
    deadlines.ts    Tree, rollup, pace-based risk
    strategies.ts   Lead/lag attainment, health verdicts
    plans.ts        Phases, burndown, next steps
    executions.ts   AAR helpers, streaks, lessons
    links.ts        The undirected link graph
    metrics.ts      Everything the dashboard needs, in one pass
    wisdom.ts       Daily rotation

  state/
    reducer.ts      Every mutation, in one switch
    StoreContext.tsx  Load, debounced autosave, write-through
    router.ts       Hash routing

  scripts/
    page_digest.py  Local email digest — reads your data file, sends via SMTP
    digest.mjs      The same idea for GitHub Actions

  integrations/
    ics.ts          RFC 5545 calendar generation
    notify.ts       Browser notifications
    email.ts        EmailJS digest

  components/     React. Primitives, charts, linking.
  views/          React. One file per screen.
  styles/         tokens → base → layout → components
  data/wisdom.ts  The corpus
```

**`core/` and `domain/` import nothing from React.** That is deliberate: the
data model and the rules that operate on it should outlive any decision about
how to draw them. If you ever rewrite the UI, those two directories come with
you unchanged.

### Changing things

| You want to… | Edit |
|---|---|
| Add a field to a record | `core/types.ts`, then `core/factories.ts`, then the relevant view |
| Change how progress rolls up | `domain/deadlines.ts` → `deadlineProgress` |
| Change what counts as "behind" | `domain/deadlines.ts` → `deadlineRisk` |
| Change the Home numbers | `domain/metrics.ts` → `dashboard` |
| Add a quote or practice | `data/wisdom.ts` |
| Change the auto-lock default | `core/types.ts` → `DEFAULT_SETTINGS.vaultAutoLockMinutes` |
| Restyle anything | `styles/tokens.css` first — almost everything derives from it |
| Add a screen | `views/`, then register it in `state/router.ts` and `App.tsx` |
| Change the data shape | Add a step to `core/migrations.ts` and bump `SCHEMA_VERSION` |

Migrations matter. Old data must keep opening; silently discarding records that
no longer match the current types is how personal tools lose a year of
someone's work.

---

## Design notes

The visual language is the drafting sheet and the instrument panel — structure
drawn with hairline rules on a strict grid, no shadows anywhere, corner radius
never above 2px. Appropriate for a planning tool, and a nod to the Bauhaus
idiom this was written for.

The governing rule is **colour only where attention is needed**. On-pace work
gets none. Amber means watch, crimson means behind, blue is reserved for things
you can click. That means a coloured pixel anywhere on screen is information,
not decoration.

Chart palettes are chosen separately for light and dark surfaces rather than
flipped, and each trio was validated for lightness band, chroma, colour-vision
separation, normal-vision separation and contrast. Every chart carries direct
labels and a table view, so identity is never conveyed by colour alone.

Numbers are the display type: tabular figures, tightly tracked. A serif appears
in exactly one place — the thought of the day — because it is the one place the
app speaks in someone else's voice.

---

## Influences

The patterns were taken from tools and methods that have been tested at scale,
not invented here:

- **Linear** — deriving a parent's progress from its children rather than
  letting it be entered by hand
- **Hoshin Kanri / the X-matrix** (Yoji Akao) — making the links between
  objectives, measures and work explicit, because strategy fails in the links
- **The 4 Disciplines of Execution** (McChesney, Covey, Huling) — separating
  lead measures from lag measures and never averaging them
- **Good Strategy Bad Strategy** (Richard Rumelt) — diagnosis, guiding policy,
  coherent action as the three required fields
- **After-Action Review** (US Army TC 25-20) — the four questions, in order
- **Managing Oneself** (Peter Drucker) — writing the expectation down before
  the outcome
- **Local-first software** (Kleppmann, Wiggins, van Hardenberg, McGranaghan) —
  why the data lives on your machine

---

## Browser support

Current Chrome, Edge, Firefox and Safari. IndexedDB, WebCrypto and CSS Grid are
all required and all widely supported. The File System Access API — the "keep a
live copy on disk" feature — is Chromium-only; everything else degrades to the
download/upload route automatically.

## Licence

MIT. See `LICENSE`.
