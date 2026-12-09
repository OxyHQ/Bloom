---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A stack that goes away with no other to own the address says the pathname once what is built in its place is, not `/` at once: a region
  that read the pathname and built the stack again (an app's shell) disposed it, read `/`, then the new stack's path, and built itself
  again for ever on every address but the root (Mention's `/watch` and `/videos` froze the page).
