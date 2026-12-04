---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- An embedded Android island can report its natural Compose height at the width assigned by its parent. Set `measureContent` and handle `onIslandContentSizeChange` to lay out a panel inside a scrolling page, including after text size and available width change.
- Grouped settings rows on Android respect line limits and move a trailing control below its label when the text needs more room.
