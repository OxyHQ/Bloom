---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.animation(Animation, value)` on the DOM: an app's own length, cubic-bezier and wait as the scope's transition
  (`--bl-motion-wait` beside `.delay()`); a change of the value that resizes the view plays its size from the size it
  showed (the runtime measures it, `ResizeObserver`); a timing of no length commits the change at once, so the next
  plays from it.
