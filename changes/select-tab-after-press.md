---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- `Select` on the web: Tab on the trigger of an open list closes it and keeps focus on the
  trigger, as Tab from inside the list does. A press opens the list without moving focus, so Tab
  used to move focus to the next control behind the still-open, modal list.
