---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Kotlin, a screen's `.footer` is placed as Bloom's Screen places it (`inset`): the content's room ends 16 above it, so a list is cut there instead of running under it, and the footer clears the navigation bar.
- On Kotlin, a screen's footer steps aside while the software keyboard is up, as Bloom's Screen hides it, and the room it kept is the content's again.
