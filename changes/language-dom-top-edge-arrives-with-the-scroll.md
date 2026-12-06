---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On the web, a top toolbar's `auto` edge (`.scrollEdge(.auto)`, and a toolbar that says nothing) arrives with the scroll instead of being drawn at rest: a profile's header over its banner is its buttons and nothing else until the page scrolls, then the blur (and, on a touch screen, the soft fade of an overlay screen's content) comes in over the first 20px, as the original's `scrim="auto"` does. It is a scroll-driven animation of one number (`--bl-edge-progress`) on the page's scroll in the document and on the screen's outermost scroller in a Deck panel, the compact pane and a sheet, one rule set (`design-tokens/top-edge-scroll.ts`). `always`, `none`, `soft` and `softToolbar` are as they were; a browser without scroll timelines keeps the whole edge at rest.
