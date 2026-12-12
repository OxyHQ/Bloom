---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- One line under a toolbar and its tabs: an underline `Tabs` strip's baseline is it, docked or not, and `bloom check` fails a second one
  (B0529): a box that holds the strip and rules its own foot (`.border(…, .bottom)`), or the view right under the strip ruling its
  top (`.border(…, .top)`). A row that draws the rule itself edge to edge (a card's header) sets `.separator(.none)` on its strip.
  Mention's search band drew the strip's baseline and its own 3 px under it. The toolbar contract's §9 lists it.
