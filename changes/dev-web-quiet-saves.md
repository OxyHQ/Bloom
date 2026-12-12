---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom dev web`: a save that compiles to what the page already runs (the file written again as it was, or written in two steps and seen between them) tells the page nothing; it sent a second `update`, and the page evaluated its modules again for nothing. A save after problems is still news, so the page clears them.
- `bloom dev web --port 0` listens on a port the system picks and names it in the line that says where the page is. A port picked by its caller and let go could be taken by another process while the first build ran.
