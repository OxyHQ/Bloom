---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The page's `#root` has no inline `height:100%`: a root that fills the window says so itself (`#root:has(> .bl-fill-h)`), and a document page grows with its content.
