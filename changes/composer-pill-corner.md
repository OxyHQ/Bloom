---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The pill composer is a capsule when folded and a 28 dp rounded rectangle when it has focus, on Kotlin, Swift and the DOM: its card took `.corner(.xl)` (20 dp), which read as a rounded rectangle at 52 dp high. `.corner(.xxxl)` clamps to half the height, so the radius follows the card's height with no step (React Native's is `9999` folded and `26` stacked).
