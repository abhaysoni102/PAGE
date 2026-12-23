import { useEffect } from 'react';

/**
 * Re-lock after a period with no interaction.
 *
 * Only pointer, keyboard and touch events count. Scroll is excluded on purpose:
 * inertial scrolling keeps firing long after someone has walked away, which
 * would quietly defeat the timer.
 */
const ACTIVITY = ['pointerdown', 'keydown', 'touchstart'] as const;

export function useIdleLock(enabled: boolean, minutes: number, onIdle: () => void): void {
  useEffect(() => {
    if (!enabled || minutes <= 0) return;
    const limit = minutes * 60_000;
    let timer = window.setTimeout(onIdle, limit);

    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(onIdle, limit);
    };

    for (const event of ACTIVITY) window.addEventListener(event, reset, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const event of ACTIVITY) window.removeEventListener(event, reset);
    };
  }, [enabled, minutes, onIdle]);
}
