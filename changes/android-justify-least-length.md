---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: a TV fix the owner asked for today; a stack in a scroll with .justify and a least length now spreads its children as the web already does, in every app'
---

- On Android, a stack's `.justify(…)` spreads its children over its least length in a scroll's direction, as the web's `justify-content` beside `min-height` does: `VStack { … }.justify(.end).frame(width: .full, minHeight: 300)` in a page that scrolls puts its children at the bottom of its 300 points instead of the top (Mention's TV hero). A row in a row that scrolls does the same over `.frame(minWidth:)`.
