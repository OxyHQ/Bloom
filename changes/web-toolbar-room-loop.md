---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.onToolbarRoom` watches what the room is measured against (the toolbar's row, what leads, the other actions) and never the action it reports for nor their group: the app grows the action to the room it is told, and the observer answered that growth in the frame it was written (the browser's "ResizeObserver loop" error on every "Ask Alia" caption change).
