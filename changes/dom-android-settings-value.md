---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `SettingsValue(text)` is drawn on the DOM and on Android (Bloom's `SettingsValueField`): a settings row's value in a 32 tall field on the popover's fill, 202 wide (180 in the narrow layout), corner 10, its text one line, muted while `.muted(true)` (a value not set yet), `.icon` a 20 glyph before it. A build that used it was refused (B0960).
