---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android: `AgentAvatar` takes a character built from parts (`shape`, `eyes`, `eyewear`, `eyeSpacing`, a preset that may be
  none) and `.mood(…)`: a look that is a packed preset's own draws that preset (`AgentAvatarPresets.looks`, written by
  `bake.ts`). Another look, eyes spaced their own way and the mood have no frames on Kotlin yet (the DOM draws them live): the
  box stays empty and the character is drawn without its mood.
