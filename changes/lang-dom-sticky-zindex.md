---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer (`/dom`) draws `.sticky()` on any view, held at its scroll container's edge (the
  top by default, or `.bottom`) as the React path's web `position: sticky` at 0, and `.zIndex()`, a
  level of Bloom's `Z_INDEX` scale by name (`.floating` is 10), a number or `auto`.
