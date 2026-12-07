---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Swift: a view-typed value handed to a slot of another view (`PortableMessageAction(…, emptyAction: emptyAction)`) is written as the content of the slot's `@ViewBuilder` closure (`{ emptyAction }`); the bare value matched no overload and the standalone iPhone check failed with `generic parameter 'EmptyAction' could not be inferred`.
