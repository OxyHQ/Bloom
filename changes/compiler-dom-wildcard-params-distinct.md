---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the DOM every closure names each wildcard parameter on its own: `.onChange(of:) { _, _ in … }` (and a builder's, a list row's or a tuple closure's `_, _`) was `(_, _) =>`, which JS refuses ("Duplicate parameter name not allowed in this context"), so the page or its hot update failed to load.
