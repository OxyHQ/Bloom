// Bloom's own words in the DOM runtime's controls (the bottom toolbar's Close, Send, Expand, its search's name): the words every app's
// controls say (`runtime/assets/strings.json`), which a build registers under `bloom.` in each language the app ships, after the app's
// own catalogs. They are read through the standard library's catalogs, as `String.common(_:)` reads them: the standard library hands
// its lookup here (`stdlib/Bloom/runtime.ts`, through `locale-signal.web.ts`), and a control drawn before it (or in an app that ships
// no catalog) says the word's English. A binding that reads a word draws again when the language changes (`localeRead`).
//
// Android's runtime reads the same keys (`BloomWords`, `LocalizationExterns.kt`) and SwiftUI's through `String.common(_:)`.

import { localeRead } from './locale';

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
  expand: ['bloom.expand', 'Expand'],
  search: ['bloom.search', 'Search'],
  send: ['bloom.send', 'Send'],
} as const;

/** One of Bloom's own words, in the reader's language. */
export type BloomWord = keyof typeof WORDS;

/** `word` in the reader's language, its English where no catalog has it. Read in a binding, it draws again when the language changes. */
export function bloomWord(word: BloomWord): string {
  localeRead();
  const [key, english] = WORDS[word];
  return lookup ? lookup(key, {}, undefined, undefined, english) : english;
}
