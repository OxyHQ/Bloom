---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- A web page boots with no grapheme break table. Every browser Bloom's apps support splits
  characters with `Intl.Segmenter`, so UAX #29's rules and their tables (about 21 KB minified,
  6 KB gzip) are a chunk of their own that only a browser without one loads. It starts loading as
  the strings load, and a character there is a code point until it is in. Native (Hermes) keeps
  the rules as before.
