---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: changed
approved: 'the owner, 2026-12-17 (through the coordinator, for Gemies #372): a call goes on while the person navigates, its minimised pill above the tabs on every screen, as WhatsApp does; global because the pill belongs to the call, not to a screen'
---

- `BottomAccessory.show(id) { view }` and `hide(id)` (BottomAccessory.bloom): a view the app's bottom toolbar keeps above its island on
  every screen, written from anywhere, drawn by whatever bar the app has (NavigationStack's tabs or its own `BottomBar`) on its own
  glass capsule in every mode but `.hidden`, in place of the bar's own `.accessory` while it is up (the one shown last in front), its room
  the page's too. The DOM, Android and iOS draw it. BloomUI's `CallDock.minimise()` shows the call's pill there itself and `restore()`,
  `expand()` and `end()` take it away, so a minimised call rides above the tabs as the person navigates, with no app glue
  (`pillStatusLabels`, `pillLabels` are its words). An app that placed `CallDockPill` itself (Gemies' chat) drops that placement.
