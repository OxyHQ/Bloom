---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-29: use one reading gradient on every toolbar layout'
---

- On the web a toolbar over a cover reaches the same opacity as a list toolbar.
  A bottom toolbar owns its gradient even when it contains a tab bar. Switching
  to an editor keeps the same fade above the controls.
- A panel passes the bottom inset to grouped controls once, including when
  switching between search and composition. A long placeholder stays on one
  line in a narrow composer. The draft can still grow as the person types.
