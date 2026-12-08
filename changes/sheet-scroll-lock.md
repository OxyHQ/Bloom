---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The page under an open sheet or dialog does not scroll on the DOM: the document's root is locked with the body (a hidden body alone does not stop a root that has an overflow of its own), the offset is kept and the backdrop takes no gesture.
