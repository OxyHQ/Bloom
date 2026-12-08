---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A web `BottomSheet` with `.sizing(.fill)` and `.scrollable(false)` gives its height to its content: the body, its content and the sheet's view are one column the panel's height, so a view that fills the height takes what is left and a conversation's composer stays at the panel's foot (Ask Alia's composer was 1,941 px down a 784 px sheet; it now sits at its foot) while its thread scrolls in its own scroller.
