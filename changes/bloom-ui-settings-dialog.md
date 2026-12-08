---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- BloomUI's `SettingsDialog` (`import SettingsDialog`, docs/settings-dialog.mdx): the kit's settings modal in Bloom's language. The app declares its pages
  (`SettingsDialogGroup`, `SettingsDialogPage`: id, title, glyph) and each page's view; Bloom opens them as a dialog on the web (the list as a 274 rail beside the
  page from `lg`, the list and then the page below it, in the language's `Dialog`) and as screens of the navigation stack on Android and iOS (the list, then each
  page pushed with Back). `SettingsDialogState` is the app's one state (`open(page)`, `show(page)`, `leave(route)`, the settings route the stack pushes); `SettingsDialogScreen` is
  the settings route's screen and `SettingsDialog` the shell's dialog. Options: `pageTitle`, `header`, `pageActions` and `labels` (with an optional search).
