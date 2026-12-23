/**
 * Service worker registration.
 *
 * Registering makes PAGE open with no network and makes it installable as a
 * desktop or phone app. It is entirely optional: every failure path here is
 * swallowed, because the app works the same without it.
 *
 * Service workers only run over HTTPS or on localhost. Opening the built files
 * straight from disk (file://) will not register one — and will not run the app
 * at all, since ES modules are blocked on that protocol. Serve it instead.
 */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  if (!window.isSecureContext) return;

  window.addEventListener('load', () => {
    // Relative to the document, so it works from a domain root or /<repo>/.
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* Offline support is a bonus; never let it break startup. */
    });
  });
}
