---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `$navigate` (`@oxy.so/bloom-language/dom`): `navigate(href, params)` on a
  page the DOM draws is a same-tab document navigation to the URL the React router would push
  (each `[segment]` from its params, a `(group)` left out, the params left over the query), its
  place read when it is pressed. Every other route of the app is still its React document, so
  the page goes there as a link does.
