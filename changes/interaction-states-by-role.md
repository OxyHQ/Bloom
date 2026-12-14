---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
existing: changed
approved: 'the owner, 2026-12-14: hover only where the original had it'
---

- [Interaction states](../docs/interaction-states.mdx) come from a surface's role, as the original React Mention and its kit drew
  them, no longer from `.onPress` alone: a `ListItem` with a press, a sidebar row, a settings dialog's side row, a `TableRow` with a
  press, a plain `Button`, an engagement action, a composer's suggestion and a `.hoverHighlight()` stack keep their hover and press;
  a view with only `.onPress` (the sidebar's logo, a story in the stories row, a profile's counts and highlights, an avatar, an image,
  a media tile, a card), a plain `Button` that holds a picture (an `Image`, an `Avatar`, a `Video`), a view in a `.link(href)`, a
  `GroupedSectionItem` and a tab take none. Every pressable keeps the keyboard's
  focus ring. `.interactionStates(true)` is a custom row's opt-in; `.interactionStates(false)` still takes a role's layer away.
  A `NavigationLink` scales and fades a little while pressed again. `SidebarRail` and `TreeSection` no longer opt out.
