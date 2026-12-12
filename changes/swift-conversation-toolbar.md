---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: a toolbar built from a view handed to a function (BloomUI's `conversationToolbar`) compiles: `.titleVisual { visual() }` is a view builder, so the handed `() -> any View` is drawn erased, and `.titleAction(label, action)` takes an optional label (none: no press), as on the web ("no exact matches in call to instance method 'titleVisual'", "value of optional type 'String?' must be unwrapped", which stopped Gemies' iOS build).
