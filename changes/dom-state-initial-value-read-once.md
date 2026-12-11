---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the web a `@State`'s initial value is read once, when its view is made, as SwiftUI reads it, never by the computation building the
  view: a prop the initial value named subscribed that computation, so a change of the prop made the whole view again, with fresh state
  and its `.task`s run again. The stories viewer opened from a profile's ring hung the page and ran it out of memory that way: its task
  marked the item seen, the seen mark changed the ring's person, which `@State var page = storyStart(users, start)` read through
  `start`, and the viewer was made again without end. The initial value is emitted inside `untrack`, unless it is a literal.
