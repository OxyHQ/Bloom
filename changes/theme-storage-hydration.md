---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Keep theme preferences in memory when the browser blocks local storage. Bloom now reuses the first asynchronous storage read and applies the app defaults if that read fails.
