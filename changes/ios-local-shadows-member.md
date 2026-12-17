---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
opt-in: "a local named as a member of its class (`var audio` in `func audio(…)`), on iOS"
---

- iOS: a local named as a member of its class shadows it from its declaration on: `var audio = VoiceAudio(…)` then
  `audio.setInputMuted = …` inside `func audio(…)` writes the local's field, not `self.audio`'s (Gemies' VoiceDevice did not compile).
