---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android and SwiftUI: a dialog button's `onPress` runs once the dialog has gone, after `.onDismissed`, in the order the buttons were pressed, as on the web; it ran at once, under the closing dialog. A button with `shouldCloseOnPress: false` still runs at once and leaves the dialog up. One contract, documented on `.buttons` and held by the web's test, Android's (`ActionsAfterExit.kt`, run on the JVM by `dialog-actions-conformance.sh`) and SwiftUI's (`DialogActionsTests`).
- Android: an `Avatar` with no `.size` is 40 (`xl`), as on the web and SwiftUI and as the docs say; it was 32 (`md`). The default is the spec's (`nodes.avatar.defaults.size`), which `generate:dom` writes for every runtime (`tokens.avatarDefaultSize`, Kotlin's and Swift's `avatarDefaultSize`), and the spec's generator checks it is a token of the node's set.
