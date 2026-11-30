---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- A view that draws a settings row (`SettingsSection`, `SettingsSelect`, `SettingsValue`, a text
  or date field) no longer links Bloom's whole settings dialog. The rows come from
  `@oxy.so/bloom/settings-modal/rows` and `/fields`, not the `settings-modal` index. In Mention,
  the dialog (about 50 KB minified) had moved into web boot through one such view.
