---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Web: a framed `AppShell`'s context column in the document has the protected zone a pinned card has (`app-shell-context-frame`: `--bl-frame-top` and `--bl-frame-bottom` are the gutter). What sticks in it (`.sticky(.top)`, Mention's rail search) is held at the panels' top inset, level with the main panel's toolbar, instead of rising into the gutter to the window's top (0 -> 8 in Mention), and what scrolls under it is veiled in the gutter, as the card's frame veils its own.
