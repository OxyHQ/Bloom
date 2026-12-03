---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- SwiftUI views accept typed `Color` inputs for foregrounds, backgrounds and borders. Explicit sRGB and hex colours retain their alpha, and semantic roles follow the local theme.
- A frame can combine a relative width with a measured height, or a measured width with a relative height.
- On a press target with an optional long press, holding fires one action and VoiceOver activation fires the tap action.
- Native text and controls resolve the PostScript name of Bloom’s bundled Inter face so their metrics match React Native when it registers the public font alias.
