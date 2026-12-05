---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---
- Keep glass controls and menu triggers inside the bottom sheet that presents them. Nested sheets use their own surface and release their controls when dismissed.
