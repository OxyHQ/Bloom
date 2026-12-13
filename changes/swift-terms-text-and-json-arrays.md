---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: `SubscriptionPlans`' `terms` given text is drawn as a `Text` (the web and Android take text or a view), and `Array.encode` of a `[JSONValue]` writes the runtime's `[JSONValue]` instead of the checker's `Foreign(unknown)`: oxy's Plus screen and profile fields stopped Gemies' iOS build.
