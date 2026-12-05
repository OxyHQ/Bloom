---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- The DOM renderer's top toolbar, bottom toolbar and composer are `position: sticky` in the flow of a document-flow screen, so they reserve their own room (the content starts after the toolbar and ends before the bottom toolbar, with no padding by screen) and the content passes under them with their blur. `--bl-chrome-top` and `--bl-chrome-bottom` are the room they take, for a row of the content that pins under the toolbar (`top: var(--bl-chrome-top)`); anchors and `scrollIntoView` land clear of both bars (`scroll-margin`).
