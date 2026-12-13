---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- [Interaction states](../docs/interaction-states.mdx): every pressable surface (a view with `.onPress`, a `ListItem`, a
  `GroupedSectionItem`, a `Card`, the view in a `.link(href)` or a `NavigationLink`, a tab, a sidebar row, a `.hoverHighlight()`
  stack) takes one look by itself: the theme's wash under a pointer (`spec.glass.wash`), a stronger one while pressed
  (`spec.glass.washPressed`, 12%), in its own corner and never a shadow, eased on the `fade` and `press` motions, and the keyboard's
  focus ring. A control inside a row (its Follow button, its ⋯) shows its own state and the row stays as it is. The web draws it in
  CSS alone, Android as the press's indication, SwiftUI as the press's button style and an iPad pointer's hover. Mention's "Who to
  follow", trends and FairCoin rows, its sidebar and its posts had no hover on the web.
- `.interactionStates(false)`: the one way to take the hover and press layer away from a view that draws its own (a media tile that
  previews itself); the focus ring stays.
