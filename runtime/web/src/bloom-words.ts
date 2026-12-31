// Bloom's own words in the DOM runtime's controls (the bottom toolbar's Close, Send, Expand, its search's name): the words every app's
// controls say (`runtime/assets/strings.json`), which a build registers under `bloom.` in each language the app ships, after the app's
// own catalogs. They are read through the standard library's catalogs, as `String.common(_:)` reads them: the standard library hands
// its lookup here (`stdlib/Bloom/runtime.ts`, through `locale-signal.web.ts`), and a control drawn before it (or in an app that ships
// no catalog) says the word's English. A binding that reads a word draws again when the language changes (`localeRead`).
//
// Android's runtime reads the same keys (`BloomWords`, `LocalizationExterns.kt`) and SwiftUI's through `String.common(_:)`.

import { localeRead } from './locale';
import { effect } from './reactive';

/** The standard library's `localize` (`String(localized:)`): the key's string in the reader's language, else `defaultValue`. */
export type CatalogLookup = (
  key: string,
  args: Readonly<Record<string, string>>,
  count: number | undefined,
  locale?: string,
  defaultValue?: string,
) => string;

let lookup: CatalogLookup | undefined;

/** The standard library hands its catalogs' lookup to the runtime (once its module runs). */
export function provideCatalogLookup(given: CatalogLookup): void {
  lookup = given;
}

/**
 * The runtime's words: each its catalog key (written whole, so a web build's strings split keeps it in the first load with the runtime)
 * and its English, which `strings.json`'s `en` says too (`compiler/crates/lang/tests/common_words.rs` holds them equal).
 */
const WORDS = {
  close: ['bloom.close', 'Close'],
  cancel: ['bloom.cancel', 'Cancel'],
  expand: ['bloom.expand', 'Expand'],
  search: ['bloom.search', 'Search'],
  send: ['bloom.send', 'Send'],
  copy: ['bloom.copy', 'Copy'],
  remove: ['bloom.remove', 'Remove'],
  loading: ['bloom.loading', 'Loading…'],
  done: ['bloom.done', 'Done'],
  copied: ['bloom.copied', 'Copied'],
  showPassword: ['bloom.showPassword', 'Show password'],
  hidePassword: ['bloom.hidePassword', 'Hide password'],
  clearSearch: ['bloom.clearSearch', 'Clear search query'],
  menu: ['bloom.menu', 'Menu'],
  notifications: ['bloom.notifications', 'Notifications'],
  breadcrumb: ['bloom.breadcrumb', 'Breadcrumb'],
  showMore: ['bloom.showMore', 'Show more'],
  showCountMore: ['bloom.showCountMore', 'Show {count} more'],
  dismissDialog: ['bloom.dismissDialog', 'Dismiss dialog'],
  dismissName: ['bloom.dismissName', 'Dismiss {name}'],
  todo: ['bloom.todo', 'To do'],
  typing: ['bloom.typing', 'Typing'],
  photo: ['bloom.photo', 'Photo'],
  albumOfPhotos: ['bloom.albumOfPhotos', 'Album of {count} photos'],
  photoOfCount: ['bloom.photoOfCount', 'Photo {index} of {count}'],
  reorderName: ['bloom.reorderName', 'Reorder {name}'],
  resizePanels: ['bloom.resizePanels', 'Resize panels'],
  moreCount: ['bloom.moreCount', '{count} more'],
  back: ['bloom.back', 'Back'],
  share: ['bloom.share', 'Share'],
  closeMediaViewer: ['bloom.closeMediaViewer', 'Close media viewer'],
  previousItem: ['bloom.previousItem', 'Previous item'],
  nextItem: ['bloom.nextItem', 'Next item'],
  live: ['bloom.live', 'LIVE'],
} as const;

/** One of Bloom's own words, in the reader's language. */
export type BloomWord = keyof typeof WORDS;

/**
 * `word` in the reader's language, its English where no catalog has it; the `{name}`s of a word that has them (`showCountMore`'s `{count}`)
 * are replaced from `args`. Read in a binding, it draws again when the language changes.
 */
export function bloomWord(
  word: BloomWord,
  args: Readonly<Record<string, string | number>> = {},
): string {
  localeRead();
  const [key, english] = WORDS[word];
  const given: Record<string, string> = {};
  for (const name in args) given[name] = String(args[name]);
  if (lookup) return lookup(key, given, undefined, undefined, english);
  return english.replace(/\{(\w+)\}/g, (hole, name: string) => given[name] ?? hole);
}

/**
 * Names `element` (its `aria-label`) with Bloom's `word` in the reader's language, and again when the language changes, until something
 * else names it (a `.label(…)` of the app): a name the app wrote is never replaced by the word.
 */
export function nameWithWord(
  element: Element,
  word: BloomWord,
  args: Readonly<Record<string, string | number>> = {},
): void {
  let said: string | null = null;
  effect(() => {
    const text = bloomWord(word, args);
    const now = element.getAttribute('aria-label');
    if (now !== null && now !== said) return;
    element.setAttribute('aria-label', text);
    said = text;
  });
}
