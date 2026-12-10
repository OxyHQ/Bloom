---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- A press on a glass button, a group or the bottom bar shows no light, no glare and no sweep: its feedback is the button's own (a glass button
  scales a little, a flat one takes its pressed fill). `glass()` takes no `interactive` option. On Android a control's press pool, lift and
  rim glare are 0 (the jelly's scale stays); a menu's press keeps its light.
