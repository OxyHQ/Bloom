---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- A view's own functions that give a value back (a view, a lookup in a model) read the `@Observable` models of its members through their
  observation, so the screen is drawn again when the model changes (a gemie's chat opened by its address stayed a skeleton: the gemie was
  looked up once, before the lists arrived). A member's model is observed right after the member that holds it.
- A row of a `VirtualList`'s ... (see the list's own note). A bubble beside a Spacer is as wide as it needs (up to its maximum) and the Spacer takes
  the rest; a screen whose body is a ZStack is the screen's size, so a long list scrolls inside it; a bottom toolbar keeps 12px under it.
