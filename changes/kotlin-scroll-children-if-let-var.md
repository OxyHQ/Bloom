---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android (Kotlin): a view passed to `ScrollArea` or `ScrollView` in place of a trailing builder (`ScrollArea(HStack { … })`) is
  its content, as a builder's; it filled the runtime's first parameter (`ScrollArea`'s `axis`) and the Kotlin did not compile. A
  `var` that starts as an `if let`'s binding (`if let v = mailbox { var name = v … }`) takes the binding's type; Kotlin inferred the
  nullable one and refused it. `bloom check` passed both (Inbox's search and Subscriptions).
