---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The DOM runtime draws `.corner(.infinite)` as the React path does (`INFINITE_RADIUS`,
  `calc(infinity * 1px)`, Tailwind's `rounded-full`). Before, it wrote `border-radius: infinite`,
  which is no CSS, and a chip drew square (found by lang-dom-mention-1 on Mention's
  /settings/fediverse/transparency).
