---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the web, a view that reads an `@Observable` model through another model's member (oxy's `account.phase`, which reads `self.backend.session.isAuthResolved`) draws again when that inner model changes, as Swift's `@Observable` tracks it: such a read of a `var` is `model.$get(field)`, which subscribes the computation it runs in. The Oxy account button had stayed on its skeleton after the session resolved.
- On the web, a view's `if` whose test needs a temp (an enum with a payload compared: `account.phase == OxyAccountPhase.resolving`) reads it inside the branch's own getter: the temp was read once before the branch, so the branch never changed.
