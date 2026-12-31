---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Native screens can select `bottomToolbar` placement, keyboard behavior and scroll edge
  with a condition. SwiftUI keeps the scrolling content and toolbar controls mounted when
  those choices change. Generated Swift also disambiguates safe area insets on macOS.
