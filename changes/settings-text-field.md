---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `SettingsTextField` (BloomUI's `SettingsDialog` module): a settings row's text field, Bloom's small `TextField` 202 wide that edits a
  draft and commits it on Return or when the caret leaves, only when it changed, saying "Saved" (a toast) unless `savedToast` is off.
  `SettingsTextField(label: "Name", value: name, onCommit: { save($0) })`, with `placeholder`, `icon`, `keyboard` and `disabled`. One
  `.bloom` source the web and Android draw.
