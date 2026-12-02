---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a `.border()` takes its width as room in the view's layout, as React Native's does (Yoga
  lays a border out as it does a padding, on the same pixel grid). Before this, a row's
  `.border(…, .bottom)` was drawn over the row, so each bordered row was a line shorter than on
  React Native. In Mention's Who to follow and Trending lists the rows drifted about 16 px by the
  sixth row on the Pixel 8a. A fixed frame inside the border (`.frame(height:).border(…)`) still
  holds the whole box, border included.
