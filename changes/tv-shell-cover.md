---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `TVShell(cover:)`: a whole-screen page over the TV shell (a sign-in). The page and the rail stay drawn under it, hidden and out of the
  focus's reach, and when the cover goes the focus returns to the view of the page it left (the page's section remembers it), where a
  sign-in drawn inside the page left nothing focused until a key was pressed.
