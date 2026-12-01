---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `Avatar` (was B0960) and its `.cornerRadius`, and imports an app's
  `defineTokens` from the DOM runtime rather than the React path's `/core` (split from any other
  name the same import brings), so a module with app tokens builds without React.
