---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- Android: a `NavigationStack`'s tabs are pages a horizontal swipe moves between, the content following the finger and the bar's plate following the pages; each page is composed the first time it is shown or comes beside the one in front and kept with its state and scroll; a tab pressed slides there; the page settled on is the tab chosen (its route). A nested horizontal scroller moves first within its bounds; a screen pushed over the tabs takes the swipe; a tab with an action of its own (a signed-out Profile's sign-in) is reached by its press only. A swipe the content cannot take (the first tab dragged towards the start) reveals `AiChatShell`'s drawer as the finger moves, settled by the fling or the half way.
