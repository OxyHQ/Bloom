---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `navigate(…, replace: true)`: goes in place of the screen in front. That is expo-router's
  `router.replace` on React (a press's navigator too) and `location.replace` on the DOM. The
  runtime's `navigate(href, params, { replace })` carries it as `Navigation.options`.
