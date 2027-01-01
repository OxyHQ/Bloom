---
package: '@oxy.so/bloom-data'
bump: patch
section: Fixed
---

- Ignore late record and list reads on closed account stores so they cannot open a database handle after cleanup.
