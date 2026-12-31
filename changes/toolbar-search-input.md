---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android uses one native editor state per bottom toolbar search or reply.
  The selection survives a delayed update from the screen. Send, Expand
  and Search read the current editor contents.
