---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- The drawer's look test (`chat-shell-same-drawer.test.ts`) matches the stylesheet's rules once per element instead of once per property and `var()`: the suite went from 56 s to 2 s, and the web runtime's whole jest run from 72 s to 9 s (ts-jest's type-check costs under half a second of it, so it stays).
