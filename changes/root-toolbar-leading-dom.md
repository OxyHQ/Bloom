---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `environmentValues.rootToolbarLeading`: a builder a shell gives the views it holds (`.rootToolbarLeading { … }`). A top toolbar built there
  that is not a sheet's, a section's or a media's builds its own control first in its leading row (`.bl-top-toolbar-root-leading`, a box of no
  layout of its own); a dialog takes it away as it gives its close. With a Back in the row the stylesheet does not draw it, under
  `[data-no-back]` it does. It is the host's control, as Back is: a toolbar that holds only it is `data-toolbar="back"`.
