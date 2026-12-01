---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `AvatarGroup(items)` as Bloom's React Native `AvatarGroup` draws its
  `stack` and `row` layouts: each member a circle of `.size()` (a token, a number, or an app's own
  `defineTokens` avatar size), the stack's 1 dp ring in `.ringColor()` (the background by default)
  with each member a third of the size under the one before it and the first on top, the row's
  `.spacing()`, and past `.max()` (5) the `+N` disc counting `.total()` when given, or none with
  `.overflow(.truncate)`. `.initials()` gives a member without a picture its name's initial. The
  app's own members (a struct with `id`, `uri`, `name`, `displayName`, `username`, `initials`) are
  read by their fields' names. The cluster and conversation layouts, `.onPressItem`, `.hoverCard`,
  `.itemAction`, `.motion` and `.shape` are reported as not drawn yet; `.variant` (a rendition
  for an image resolver) has no effect, as Kotlin loads the URL as it is.
- `Avatar(…).size()` takes a diameter in dp too (an app's `defineTokens` avatar size, or a size
  chosen by a condition between a token and one), and `.shape(.squircle)` draws Bloom's squircle;
  its other shapes are reported.
