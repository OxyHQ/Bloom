---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android keeps the natural height of growing content in a scrolling column, so a card's details and the following row stay below the photo. Listing cards give badges and the favorite button the full photo area for alignment.
- Stack links open local paths in the active navigation stack on Android and iOS. An absent optional Android press no longer disables the link. A custom press still takes precedence and external URLs still use the platform opener.
