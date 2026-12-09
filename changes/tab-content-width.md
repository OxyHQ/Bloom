---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On the web a tab drawn by `TabContent` is as wide as the screen's column: its box is a Group's (`display: contents`), so a tab that fills the width widens the stacks around it, through a ZStack too. A profile's skeleton was its content's width, centred, while the account loaded.
