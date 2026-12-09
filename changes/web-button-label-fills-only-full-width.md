---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A button's label around a view that fills the width takes the button's room only when the button itself is full width or grows (ProfileButton's row, `.frame(width: .full)`); any other button keeps its own size and its label's padding.
- A `ListItem` is as wide as its column, and the columns around it as wide as they are offered: Mention's "Who to follow" rows (a nowrap name and a Follow pill) no longer push the right rail's column past its 350.
