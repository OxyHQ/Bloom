---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A control inside a pressable row keeps its press when the press redraws it, on the web: a post's like opened the post. The rule that
  gives a press on a control to the control alone (`inner-press.ts`) walked up from the click's target as the page stood when the row
  heard the click; the browser runs the microtasks after each listener, so by then the like had filled its heart, the glyph the click
  landed on had left the page, and the walk found no control. The click is now resolved on the path the browser dispatched it along
  (`composedPath()`), so like, reply, repost, share and ⋯ never press the row, whatever they draw again under the press.
