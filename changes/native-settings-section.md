---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `SettingsSection(label) { … }` on Kotlin, drawn as Bloom's React Native `SettingsSection`
  (Mention's settings pages). The label is in `body-2-medium` in the secondary text, and
  `.description` sits 2 under it in `body-2-regular` in the tertiary text, both `.inset` from the
  sides (12 by default). The heading sits 8 above the rows, which are 8 apart. `.trailing(…)` is an
  action at the header's end, bottom-aligned, 12 from the heading. An empty or absent label draws
  no heading.
