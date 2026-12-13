---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `web.security.routes[…].appSources` (ADR 0013): whether the app's sources apply to a route's pages as well as its own. `false` makes the
  route's sources its pages' only ones (a route states exactly what it reaches); unwritten it is `true`, except for a route that makes its pages
  sensitive in an app that is not, which takes none of the app's (a sign-in page never reaches the app's analytics beacon or a third party)
  unless it says `"appSources": true`. `bloom check` names a value that is not a boolean.
- A sensitive page is `base-uri 'none'`, served without the build's `<base>`, and `Cache-Control: … no-transform` (no edge feature or proxy
  rewrites it, so nothing is injected, the zone's analytics beacon included).
