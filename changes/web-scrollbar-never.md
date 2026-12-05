---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.scrollbar(.never)` on a DOM `ScrollArea` hid nothing: it compared with `hidden`, which is not in the spec's enum. Both are read now.
