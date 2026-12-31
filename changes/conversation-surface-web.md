---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: keep shared conversations, sheet backgrounds and sidebar gestures consistent across apps'
---

- A filling sheet with its own scrolling content sizes its background to the
  whole sheet. A welcome deck scrolls above an inset composer without leaving a
  second scrollbar, and uses the supplied heading, summary and detail views.
- A visible sidebar and a modal drawer now follow the same layout decision
  when a window resizes. A docked list leaves the page interactive.
- When a conversation drops a line, it also drops that line from the selection.
