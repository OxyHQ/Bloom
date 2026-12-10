---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom build ios` and `bloom run ios` need only Xcode: Bloom writes the app's `<Name>.xcodeproj` (one app target
  over the modules' and the runtime's local Swift packages, `App/Info.plist`, a shared scheme) instead of an XcodeGen
  spec, and the SwiftUI runtime and its apps require iOS 17 (the runtime's `@Observable`). The runtime builds for the
  simulator again (`Appearance` is main-actor, `BloomThemeData.colorPresetRegistry`), `.frame(minHeight: .full)` and
  `NavigationLink(route) { … }` are drawn, and its test suite compiles.
