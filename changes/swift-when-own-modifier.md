---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: a node's own modifier in a `.when(flag)` variant (`HStack(spacing: .sm) { … }.when(collapsed) { v in v.spacing(.none) }`) is the node's own modifier with the variant's value while the flag holds and the one before it otherwise, as Android takes it, instead of a call SwiftUI's variant view does not have: BloomUI's sidebar logo stopped Gemies' iOS build.
