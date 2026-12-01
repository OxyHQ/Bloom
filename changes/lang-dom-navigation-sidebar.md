---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer draws a shell's navigation from the navigation breakpoint (`md`) up: its
  `.destinations(…)` as the sidebar's rows (links, the one at the document's path selected), its
  `.primaryAction(…)` and its `.navigationSidebar(Sidebar()…)` (a plain surface, centred content and
  a `.footer { collapsed in … }`), open where the row has room for it beside the panels and folded
  to its icons where it has not or where the reader folds it, as Bloom's `AppShell`. Below `md` the
  drawer and the bottom bar are not drawn yet (said in the console).
- A DOM button's glyph is at its size's icon size (`sm` 18, `md` 20), as Bloom's; panels give up
  their width in proportion where the row is short of it.
