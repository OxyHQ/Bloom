---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `TopToolbar(title).presentation(.section)`: the toolbar of a section of the content (a feed band's
  "Who to follow" and its "See more", a profile section's title and its "Edit"), written where the
  section is, as SwiftUI's section header with its trailing button. Its title is the headline in bold
  (16 on 24) in the text face, one line with an ellipsis, a heading of the second level; its items are the Buttons as
  written, not the floating toolbar's glass islands. It is in the flow (no inset, no row height, no
  safe area, no edge) and speaks for no screen, sheet, dialog or panel: none of them takes it for its
  toolbar, so it has no Back, close, grabber or panel controls. The DOM draws it as
  `bl-section-toolbar`, Kotlin as `SectionToolbar`.
