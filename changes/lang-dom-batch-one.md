---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws Mention batch 1's controls as Bloom's web components draw them, with
  their paints baked from Bloom's own functions:
  - `SettingsSection` (title, description, trailing);
  - `SettingsSelect`, the trigger pill; its list is the platform's `<select>` until Bloom's menu is
    drawn on the DOM;
  - `Admonition`, each type's tint, edge and glyph, the glyphs read from Bloom's icons;
  - `Checkbox`, with description, read-only and indeterminate.

  Text keeps React Native's web defaults: spaces kept, long words broken, and `RawText` in
  react-native-web's face. A button's palette reads the layer one step up, as Bloom's does.
