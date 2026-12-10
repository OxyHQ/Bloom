---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- SwiftUI: `.blur()` with no radius is the island it is on Android and the web (the view on Bloom's glass in a
  capsule); it did not compile, and Bloom's NativeBench now builds for iOS.
