import type { Href } from 'expo-router';

/** A value a path segment takes as written: no `/`, `?`, `#`, `%` or space to reroute or escape. */
const PLAIN_SEGMENT = /^[^/?#%\s]+$/;

/**
 * `navigate(href, params)`'s target as expo-router takes it. When every param fills one of the
 * route's `[segment]`s with a plain string or number, the path itself (`/p/[id]` with `{ id: 7 }`
 * is `/p/7`), as a TSX handler's `router.push(`/p/${id}`)` wrote it, so what reads the target
 * (a test, a hover preview, analytics) sees the same string. Otherwise (a query param, a value
 * that would need escaping, a catch-all) expo-router's `{ pathname, params }`.
 */
export function routeHref(href: string, params?: Record<string, unknown>): Href {
  if (!params) return href as Href;
  let path = href;
  for (const [key, value] of Object.entries(params)) {
    const segment = `[${key}]`;
    const text = typeof value === 'string' || typeof value === 'number' ? String(value) : null;
    if (!path.includes(segment) || text === null || !PLAIN_SEGMENT.test(text)) {
      return { pathname: href, params } as Href;
    }
    // A function, so a `$&` or `$1` in the value is itself (String.replace's patterns).
    path = path.replace(segment, () => text);
  }
  if (/\[[^\]]*\]/.test(path)) return { pathname: href, params } as Href;
  return path as Href;
}
