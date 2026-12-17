// Service-worker registration for production builds. The server's CSP
// (`script-src 'self'`) forbids inline scripts, so registration runs from this
// bundled module instead of vite-plugin-pwa's injected snippet (`injectRegister:
// false`). Dev stays unaffected: the worker is only built/registered in prod
// builds, and this no-ops when `prod` is false.
export interface RegisterOptions {
  /** Production flag — `import.meta.env.PROD` in the built app. */
  prod?: boolean;
  /** Base path of the app (defaults to vite's BASE_URL). */
  base?: string;
}

export function registerServiceWorker(opts: RegisterOptions = {}): void {
  if (!(opts.prod ?? import.meta.env.PROD)) return;
  if (
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !navigator.serviceWorker
  )
    return;
  const base = opts.base ?? import.meta.env.BASE_URL;
  // `sw.ts` registers skipWaiting + clientsClaim, so a fetched update takes
  // over and posts `PRIME_UPDATE` — the app surface shows a reload toast.
  void navigator.serviceWorker.register(`${base}sw.js`).catch(() => {
    // A failed registration (e.g. storage partition) is retried on next load.
  });
}
