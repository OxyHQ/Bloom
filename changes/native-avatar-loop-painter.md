---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- Native Android canvas hosts can draw the same vector character and cached idle animation as
  `AgentAvatar` using `loadNativeAvatarRest` and `AvatarLoopPainter`. A matching first frame is
  available on a cold start and under reduced motion. (Its code already shipped in 24.5.0, whose notes left it out.)
