---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws a TS component with text children (`Text(style: …) { String(localized:
  …) }`): the text is the slot's string prop, read with the other props, so a change draws it
  again. This was B0960. Mention batch 1's VideoFeedTabs now compiles for the DOM (15 of 16 files).
