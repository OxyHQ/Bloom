---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
existing: unchanged
---

- The web compiler keeps stable view identities out of unrelated model updates and checks optional view slots without constructing their contents. Conditional bindings share their derived value.
