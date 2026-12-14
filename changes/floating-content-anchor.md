---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `.floatingContentAnchor()`: a view says it is top chrome for the floating view of the `VirtualList` its row is in (`.floatingContent`, an
  "N new posts" pill). While that row is on screen the pill hangs from its foot, never over it; once it has scrolled up under the row the
  list pins (`.stickyIndices`) the pill is under that row's foot as before. Mention's "What's new?" composer under Home's tabs says it. The
  web places it in CSS (anchor positioning and a line sticky at the toolbar's foot, nothing measured by a script), Android from the lazy
  list's layout and iOS from the view's frame, one rule on the three (`floatingLineTop`, `bloomFloatingLineTop`). A list with no such view
  is drawn as before.
