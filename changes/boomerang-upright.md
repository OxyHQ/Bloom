---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `MediaRender.boomerang` turns a recording's frames upright when they are read as stored (a phone held upright records them on their
  side, with a turn in the file): frames read by index came unturned.
