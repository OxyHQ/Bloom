---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.tracking(0.5)` (`.tracking(-1)`, `.tracking(spread)`): a letter spacing in points, as SwiftUI's `.tracking(_:)` takes it, beside the em tokens (`.wide`). The checker takes a number written out or computed (a `points` parameter of the spec); the DOM writes it in px, Android in sp (`Text(trackingPoints:)`). A number written out used to be refused (B0502).
