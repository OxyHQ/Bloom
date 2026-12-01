---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A `Button` whose label is a string is drawn with it, as one whose label is a `Text` is:
  `Button(title).onPress { … }` with `title: String`, and `Button(String(localized: "…"))`,
  compile to the string itself as the button's child, which the label read only from `Text`
  nodes, so the button drew no label and had an empty accessible name.
