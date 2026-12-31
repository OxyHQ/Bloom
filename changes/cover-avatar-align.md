---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-30: align the avatar with its cover when its size changes in Bloom'
---

- `CoverHeader` centres the avatar cutout on the cover edge using half its
  diameter. An explicit `overlap` still controls the position.
