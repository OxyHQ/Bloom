---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- BloomUI's `Sidebar(team:)`: the active workspace as a switcher at the top of the sidebar (the kit's `team` with
  `teamPlacement="topToolbar"`), `SidebarTeam(name:avatar:person:menuLabel:menu:)`. Its trigger is the team's picture (32, the
  squircle; the circle for a person's own workspace, `person: true`; the skeleton disc while it loads) centred in the lane the
  panel's controls share, and, in the slot that clamps while the panel collapses, its name and the up-and-down chevron; hovered a
  ring in the border colour, focused the sidebar's ring. It opens the app's rows (`menu`: its workspaces as `Item`s with their
  `.avatar`, `.subtitle` and `.checked`, its actions in a `Section`), named by `menuLabel` ("<name> menu" without one). It takes
  the logo's place in the header row when the sidebar has no logo (in the docked panel, the rail and the drawer), and sits under the
  row when it has one.
