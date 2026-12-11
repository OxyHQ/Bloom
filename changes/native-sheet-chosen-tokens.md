---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android and SwiftUI: a sheet's `.sizing`, `.material`, `.dragIndicator` and `.glassTransition` take a condition between their tokens, as the web does (`.sizing(creating ? .fill : .content)`, nested or in parentheses): the runtime's argument of that condition. They took only a written token, and Mention's "Add to highlight" sheet (`.sizing(adding.creating ? .fill : .content)`) stopped every push's Android check. A written token is emitted as before.
