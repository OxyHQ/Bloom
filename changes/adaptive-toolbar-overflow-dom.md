---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: keep toolbar actions within the panel and reachable through More on small screens'
---

- A toolbar that starts wider than its panel now reports the available inner
  width to ToolbarActions, including padding and leading controls in both
  text directions. Lower priority actions go into More as the room narrows.
