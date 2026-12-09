---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `bloom dev web`'s problems panel blocks the page only with its pill (collapsed) or its panel (open): its host and box take no press (`pointer-events: none`), so the box's gap, the status line over the pill and any room the host takes are the page's.
