---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A border along one side (`.border(color, width, .bottom)`) takes its width in layout on Kotlin,
  inside the view between its edge and its padding, as Yoga lays out `borderBottomWidth`. It was
  only drawn, so a list row over a 0.5 rule was 1.3 px shorter than React Native's on the Pixel 8a,
  and Mention's trend rows drifted up a pixel or two a row. A hairline still takes no room.
