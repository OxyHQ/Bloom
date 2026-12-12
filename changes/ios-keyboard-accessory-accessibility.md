---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: `KeyboardOverlay`'s controls are in the accessibility tree: VoiceOver and XCUITest found none of them. Its panel's controller took the whole `EnvironmentValues` of the island it was written in (`.environment(\.self, …)`), which carries that hosting controller's own SwiftUI state, and a hosting controller given another one's draws its views but exposes no accessibility elements (measured on the simulator: a hosted button is found without the copy and not with it). It now takes the scheme, the locale, calendar and time zone, the layout direction, the type size and font, and Bloom's theme and control values. The panel also goes beside the window's hosting view instead of inside it (UIKit: "Adding 'UIView' as a subview of UIHostingController.view is not supported"), as no child of that controller (UIKit's hierarchy check raises for a child whose view is outside its parent's). The simulator's `testAccessoryFromClippedIslandKeepsEditingInTheSameWindow` failed on every run for this.
