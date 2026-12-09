---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- `bloom build web` keeps what it compiled (`.bloom/cache/dom/`, with what `bloom check`'s web pass compiled): a module whose text and whose imports' texts are unchanged is not compiled again. A second build of Mention takes 1.5 s instead of 10 (55 s on an unoptimized compiler), Gemies' 0.9 s; the page is byte for byte the one a clean build writes.
