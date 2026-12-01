---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin/Compose: Mention's row modifiers.
  - `.justify(…)` on `HStack`/`VStack` spreads the children over the room the stack has, as CSS's
    `justify-content` does beside its gap (`between`, `around`, `evenly`, `center`, `end`).
  - `.margin(edge, size)` is room outside the view.
  - `.role(…)` sets what a screen reader calls the view.
  - `.pressFade(…)` fades the view while its `.onPress` is pressed, as React Native's
    TouchableOpacity does (0.2 without a token).
  - A `ScrollView`'s `.contentView { v in v.padding(…).spacing(…).align(…) }` lays out its content,
    with tokens written as text too.
  - A length token of the space scale (`.frame(minHeight: "44")`) is that space.
