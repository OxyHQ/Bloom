---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-14: no flash on first navigation'
---

- A split web build's screen opened for the first time after a load is drawn whole from its first
  frame: the stack waits for the screen's code before it changes screen (the screen in front stays,
  the stack `aria-busy`; at most 4 s, after which it opens the screen and draws it in place as
  before), instead of drawing it empty and filling it in a moment later, its toolbars and content
  jumping in under the transition (every screen's first visit on mention.org). A link's screen is
  also asked for at a press's start (`pointerdown`). `bloom dev web` and builds that split nothing
  are unchanged.
