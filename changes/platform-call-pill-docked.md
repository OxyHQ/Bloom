---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
opt-in: 'BottomAccessory.show'
---

- From 768 a docked sidebar takes the tabs' place (`AiChatShell`, and BloomUI's `AppShell` on it), which hid the whole bottom bar, so the
  view the app shows from anywhere (`BottomAccessory`: `CallDock`'s minimised call) had nowhere to go on a wide window. The bar now
  keeps that view alone at the page's foot where the tabs were, on its own capsule, the tabs, their companion and the composer still
  hidden; with no such view the bar is hidden as before. Android and iOS keep their tabs beside a docked sidebar, and the pill with them.
