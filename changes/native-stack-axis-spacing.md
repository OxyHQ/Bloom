---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `.horizontalSpacing()` and `.verticalSpacing()` on a stack compile and draw.
  - A wrapping HStack's gap between children is `.horizontalSpacing`, and its gap between lines
    is `.verticalSpacing`. These are CSS's `columnGap` and `rowGap`; a profile's meta line uses
    them.
  - A VStack's gap between children is `.verticalSpacing`.
  - Before this, the emitter wrote `Tokens.*` arguments that the runtime's stacks didn't take.
