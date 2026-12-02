---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- **Kotlin text now has React Native's line box at the device's font scale.** On Android 14 and
  later, sp scales along a curve. React Native puts a line height through that curve on its own
  (22 sp at 1.15 is 23.5 dp). Compose kept the line height in proportion to the scaled font size
  instead (24.9 dp), so every line was 6-8% taller on a phone with larger text. The runtime's text
  styles (`textStyleOf`, the ramp styles behind buttons, rows, tabs and fields) now give Compose the
  line height as an `em` of the font, taken at the two values' own scaled sizes. At a linear font
  scale nothing changes.
