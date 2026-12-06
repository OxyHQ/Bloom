---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- DOM: the top toolbar's dock animation is attached only to a screen that has a timeline (`data-dock`, set where a named `bl-dock-mark` is held in the
  screen's own content), so a screen with nothing pinned has no dock animation and its toolbar is the base style (transparent, with the blur and fade).
  Only a row held in a screen's viewport carries a live mark: the shell's sticky columns, a rail's search box and views held in the toolbar are `hidden`
  marks that name no timeline. A screen whose pinned row is the list's first (the Home, Explore and Search tab strip) is docked at rest by design, as
  the original's `ToolbarDockProvider` is; one whose pinned row is below other content (a profile) is transparent at rest.
