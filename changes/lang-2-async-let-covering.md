---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `await a + b` reads both `async let`s, Swift's covering `await`. Before, each needed its own `await` (B0227). A throwing one still needs `try` (B0223).
