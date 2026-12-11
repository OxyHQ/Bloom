// The page's language as the DOM runtime's own state: one signal the standard library's strings and formats read
// (`stdlib/Bloom/locale-signal.web.ts`: `localize`, `preferredLocale`), so every place that drew a localized string or a
// formatted date, in a view or in a helper it called, draws again in the flush after `Locale.prefer` (or the catalog it
// waited for) changes it. Nothing is mounted again: each binding runs again where it is, and the screens keep their state.
//
// The standard library owns which locale it is (its catalogs, the stored preference); this owns only that it changed, and
// the page's `<html lang>` and `dir`, which follow it (`lang` once the server's content language has gone, `server-head.ts`).

import { $signal } from './reactive';
import { serverSays } from './server-head';

const [version, setVersion] = /* @__PURE__ */ $signal(0);
let changes = 0;
/** The app's language, as last said: the page's `lang` once the server's (its content's) has gone. */
let current = '';

/** The app's language (empty before the first). */
export function currentLocale(): string {
  return current;
}

/** Reads the page's language: the computation around the read runs again when it changes. */
export function localeRead(): void {
  version();
}

/** The languages written right to left (their primary subtag), where `Intl.Locale` cannot say. */
const RIGHT_TO_LEFT = new Set([
  'ar',
  'arc',
  'ckb',
  'dv',
  'fa',
  'ha',
  'he',
  'iw',
  'ks',
  'ku',
  'ps',
  'sd',
  'ug',
  'ur',
  'yi',
]);

/** `rtl` for a language written right to left (`ar`, `he-IL`, `fa`), else `ltr`. */
export function localeDirection(identifier: string): 'ltr' | 'rtl' {
  try {
    const locale = new Intl.Locale(identifier) as Intl.Locale & {
      getTextInfo?: () => { direction?: string };
      textInfo?: { direction?: string };
    };
    const direction = (locale.getTextInfo?.() ?? locale.textInfo)?.direction;
    if (direction === 'rtl' || direction === 'ltr') return direction;
  } catch {
    // Not a tag Intl reads: its first subtag decides.
  }
  return RIGHT_TO_LEFT.has(identifier.split(/[-_]/)[0]?.toLowerCase() ?? '') ? 'rtl' : 'ltr';
}

/**
 * The page's language is now `identifier` (or its strings arrived): everything that read it runs again in the next flush, and the
 * page's root says the language and its direction to the browser and assistive technology.
 */
export function localeChanged(identifier: string): void {
  setVersion(++changes);
  if (identifier) current = identifier;
  const root = globalThis.document?.documentElement;
  if (!root || !identifier) return;
  // A page served with its content's language keeps it while it is at that address (`server-head.ts`); the direction is the app's.
  if (!serverSays('lang') && root.getAttribute('lang') !== identifier)
    root.setAttribute('lang', identifier);
  const direction = localeDirection(identifier);
  if (root.getAttribute('dir') !== direction) root.setAttribute('dir', direction);
}
