---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Text rendered directly to the DOM uses Bloom's type ramp for body, caption and title roles, including weight-dependent line heights and letter spacing. As on the React web renderer, an outer text run aligns to the logical start and a nested run inherits its parent's alignment.
