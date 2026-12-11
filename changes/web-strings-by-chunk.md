---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Performance
---

- A web build's strings are split by the chunks that show them: the page's first load asks only for the strings its shell names or
  builds (and every key no chunk names, so none is ever missing), and each other chunk brings its own, a part per chunk and locale that
  the chunk waits for before it runs (`await globalThis.__bloomStrings?.(…)`), so a view never draws a key. The page's head asks for the
  parts of the route's chunks with the page; a route asked for before it is opened brings its strings too; a language chosen later
  loads the strings of every chunk shown before it changes. Mention's `en` on the first load: 327 KB (83 KB compressed) → 110 KB
  (30 KB). `bloom dev web` keeps one catalog.
