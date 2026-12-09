---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `TopToolbar(…).titleWeight(.bold)`: the bar's title in a weight of Text's `.weight` set (`light` to `extrabold`),
  over its own 500 (a capsule's 600), written or computed (`strong ? .semibold : .regular`); a composer's "New post"
  in bold. The DOM sets it on the title's name, Android on the label's `FontWeight`; the large title keeps its bold.
