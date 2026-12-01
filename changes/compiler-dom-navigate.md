---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- `navigate(…)` in a DOM build lowers to the DOM runtime's `$navigate` (a same-tab document
  navigation), not the React router, which pulled React's hosts into the bundle and failed late
  in Bun. Anything else that imports the language's router in a DOM build fails with a message
  that names the module and says what to write instead.
