---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: the display steps of the type ramp (`large-title-*`, `display-*`, `title-1/2/3-*`) are
  drawn in Bloom's display face, BlomusModernus, as on React Native. Bold and semibold weights take
  its Bold cut and lighter weights its Regular cut, never a synthesized bold. Before this they were
  drawn in Inter: on the Pixel 8a, Mention's sign-in banner title was 464 px wide against React
  Native's 405 px. The app's assets carry the two cuts (`fonts/BlomusModernus-Regular.ttf`,
  `fonts/BlomusModernus-Bold.ttf`); without them these steps stay in Inter.
