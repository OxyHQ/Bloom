---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a vertical `ScrollArea` speaks for its screen as a `ScrollView` and a list do, so the top toolbar's edge arrives with its
  scroll (a post, Explore, Watch, Settings had none), and `.scrollLinked` reads it. The top toolbar's edge reaches the toolbar's foot
  (its band under the controls), as the web's spans its row: it ended at the controls' foot, its ramp ran through the title row, and a
  title over a scrolled page was half veiled.
