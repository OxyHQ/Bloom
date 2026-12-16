---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `AgentAvatar` on Android draws every character the DOM draws: one built from its own parts (`shape`, `eyes`,
  `eyewear`, `accessory`, `eyeSpacing`, or no preset) and any character in `.mood(.sad)` (the head shake, then the
  dejected idle), which drew an empty box. The DOM's live engine is ported to Kotlin (the same composition, the same
  idle, reaction and work clips on the 30 fps grid, the same eye ink; its frames are the DOM's path for path) and drawn
  by the code that draws a preset; an exact preset keeps its baked frames, unchanged. A `.portrait()` composes the
  idle's first frame only, once per look. An app packs the parts' catalogue (`bloom/avatar-parts/catalog.bac`, about
  2 MiB in the APK) only when its sources draw such a character. `AgentAvatar(…).size(162)` takes a number of dp on
  Kotlin, as `Avatar` does.
