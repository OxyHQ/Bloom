// The app's own addresses (`--base`, `bloom build web`): what the page is served under, and a file of the build or a picture the app names
// by a relative path, resolved against it. Never against the document's `<base>`: a sensitive page is served without one (its policy is
// `base-uri 'none'`, the Worker's `web.security`), and a relative address there would otherwise be the page's own (`/mcp/locales/…`).

/** What the page is served under (`--base`): `/`, or `/app/`. The build writes it where `Bundle.main` reads the app's version. */
export function appBase(): string {
  const base = (globalThis as { __bloomApp?: { base?: string } }).__bloomApp?.base ?? '/';
  return base.endsWith('/') ? base : `${base}/`;
}

/**
 * `path` as an address of the app's: a relative one (`resources/a.webp`, `chunk-1a2b.js`, `assets/logo.png`) under the app's base
 * (`/resources/a.webp`, `/app/chunk-1a2b.js`), as the build's `<base>` resolves it; one with a scheme (`https:`, `data:`, `blob:`), a path
 * from the root (`/x`) or another host's (`//cdn`) as it is.
 */
export function appAddress(path: string): string {
  if (path === '' || path.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(path)) return path;
  return `${appBase()}${path.replace(/^\.\//, '')}`;
}
