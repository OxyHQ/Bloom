---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A generic call in another file or module now imports the conformance witness it passes. `titleOf(post)` with `func titleOf<T: Titled>` emitted `titleOf(post, Post$$Titled)` with no import of `Post$$Titled`, which is a `ReferenceError` at run time. A module's conformances are now offered and declared with its other names.
