---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A top toolbar title's second line (`.subtitle(…)`) is the kit's body-2 in the secondary text, 13 on 18 (`TopToolbarBase`'s `subtitle`), on the DOM and Android; it was the 12 on 16 caption, which put a dialog's inline title and its line 3 higher than the original's.
