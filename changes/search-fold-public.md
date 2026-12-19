---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`text.foldedForSearch()`'
---

- `String.foldedForSearch()`: a text as a search reads it, its accents taken off and lower-cased in the person's language, the fold
  `localizedStandardContains` matches by, public so a host that searches its own text (a thread's find bar) matches as Bloom's search
  does («Reunión ÉCOLE» is «reunion ecole»), on the web, Android and iOS.
