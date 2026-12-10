---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A navigation can choose how its screen changes: `push(route, transition:)` and `replace(route, transition:)` take a
  `NavigationTransition`, `.automatic` by default (Bloom's own change, as before) or `.sweep(from: SweepEdge)` (`.top`, `.bottom`,
  `.leading`, `.trailing`, or `.center`, a ring out of the pressed control). The sweep is Liquid Glass UI's (`sweepPage`, MIT): on the web
  the screen turns inside a view transition behind a WebGL band of colour that crosses it, the old screen cut to what is ahead of the band,
  with the reference's shader and numbers (`runtime/web/src/sweep.ts`, loaded on the first sweep); a press, a scroll or a key ends it, and
  nothing plays under reduced motion or without WebGL or view transitions. Android and iOS accept it and play their own push. Optional and
  never on by default: for the one step that changes everything, not every link (`docs/sweep-transition.md`).
