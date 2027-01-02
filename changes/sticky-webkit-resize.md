---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Prevent sticky sections from registering a second viewport size observer during WebKit layout. Sections still follow content changes and window resizing.
