---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Performance
---

- A web build writes each locale's strings to a file of its own (`locales/<locale>.<hash>.json`, `en`'s and the language's strings folded in) instead of every language in the entry. The page's head asks for its locale's file (the one the app last preferred, else the device's) while the entry loads, and the app is drawn once it is registered; `Locale.prefer` loads another on demand and redraws. Mention's entry went from 5.9 MB (1.13 MB in Brotli) to 2.3 MB (608 KB), Gemies' from 1.98 MB (421 KB) to 1.32 MB (322 KB).
