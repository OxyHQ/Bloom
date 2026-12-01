---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `routeParams(Route, kinds)` (`@oxy.so/bloom-language/router`): a route's props read from its
  URL through Bloom's panel-aware `useLocalSearchParams` (a deck panel's own params on the web),
  each by its kind (`string`, `string?`, `int?`, `number?`, `bool?`); a repeated query key is its
  first value, and props given to the route win. bloomc writes it for a route file's screen.
