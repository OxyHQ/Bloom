---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- BloomUI's `SettingsDialog` rows that run an action (`SettingsDialogPage(id:title:icon:action:)`, the kit's settings row with
  `onPress` and no page: "Manage your Oxy account", a billing portal): pressed, the row runs it instead of opening a page, on the
  web's dialog and on the native list alike. It is never selected, never the first page shown beside the rail, and has no chevron
  in the list on its own. `SettingsDialogPage` and `SettingsDialogGroup` are no longer `Equatable` (a row may hold its action).
