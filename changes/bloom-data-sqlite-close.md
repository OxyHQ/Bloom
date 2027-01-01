---
package: '@oxy.so/bloom-data'
bump: patch
section: Fixed
---

- Let pending SQLite reads and writes finish when an account store closes. Concurrent close requests now share one native close, including on a provider remount.
