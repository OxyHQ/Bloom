/**
 * `push(href:)` and `replace(href:)` in Bloom, for an app of expo-router's file routes: a web
 * URL (`http(s)://…`) opens outside the app (`Linking.openURL`); any other path goes to the
 * router the outermost `layout()` registers (Bloom's panel-aware `useRouter()`, so a deck panel's
 * routes move in that panel on the web).
 */
import { Linking } from 'react-native';

/** The moves `push(href:)` and `replace(href:)` make. */
export type HrefRouter = {
  push(href: string): void;
  replace(href: string): void;
};

let current: HrefRouter | undefined;

/** The outermost layout's router, while it is mounted (`undefined` when it leaves). */
export function registerHrefRouter(router: HrefRouter | undefined): void {
  current = router;
}

function go(href: string, move: 'push' | 'replace'): void {
  if (/^https?:\/\//i.test(href)) {
    void Linking.openURL(href);
    return;
  }
  if (!current) throw new Error(`Bloom: ${move}("${href}") before a layout() is mounted`);
  current[move](href);
}

/** Goes to `href` (`/post/42`), pushed over the screen in front; a web URL opens outside. */
export function push(href: string): void {
  go(href, 'push');
}

/** Goes to `href` in place of the screen in front; a web URL opens outside. */
export function replace(href: string): void {
  go(href, 'replace');
}
