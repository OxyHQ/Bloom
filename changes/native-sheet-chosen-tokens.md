---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android and SwiftUI: a sheet's `.sizing` (`fullScreen` too), `.material`, `.dragIndicator` and `.glassTransition` take any condition between their tokens, as the web does (`.sizing(open ? .content : (creating ? .fullScreen : .fill))`, nested or in parentheses): the runtime's argument of that condition. They took only a written token (Android's `.sizing` also a choice of fill and content since the last release, SwiftUI's nothing), so the next such modifier would have stopped an app's Android check as Mention's "Add to highlight" sheet did. A written token is emitted as before.
