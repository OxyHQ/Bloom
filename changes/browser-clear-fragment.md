---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Browser.clearFragment()`: drops the fragment from the page's address with no navigation and no history entry
  (`history.replaceState` with the same path and query, the entry's state kept), so a one-use token read from
  `Browser.fragment` (`#t=…`) leaves the address bar at once. Nothing off the web.
