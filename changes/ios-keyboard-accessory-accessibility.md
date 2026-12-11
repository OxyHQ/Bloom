---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: `KeyboardOverlay`'s controls are in the accessibility tree in a SwiftUI app. The accessory was added inside the window's `UIHostingController` view, which keeps its own accessibility tree and leaves a UIKit subview out of it (UIKit warned "Adding 'UIView' as a subview of UIHostingController.view is not supported"): the controls were drawn, but VoiceOver and XCUITest never found them, and the simulator's `testAccessoryFromClippedIslandKeepsEditingInTheSameWindow` failed on every run. It now goes beside that view, in the container that holds it (the window, or a presentation's).
