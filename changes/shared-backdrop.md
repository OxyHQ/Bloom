---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- Bloom has one backdrop on the DOM (`backdrop.ts`, `.bl-backdrop`): a dialog, a sheet (a story's too) and the media viewer all draw it, over the whole window from the first frame, and its look (the frost, the wash, the 0.28 dim) and its fade (in over 280 ms on `cubic-bezier(0.33, 1, 0.68, 1)`, out over 150 ms `ease-out`) are declared once. A sheet that unfolds from its control (`.glassTransition(.matchedGeometry)`) and the media viewer's picture that grows out of its thumbnail move on their own; their backdrop fades on its own timing, never with them. The gallery's copy of the backdrop is gone. `backdrop.test.ts` holds every overlay to it.
- `BottomSheet(…).presentationBackground(.transparent)` on the DOM: the sheet draws no panel (no material, edge, shadow or the control's fill while it unfolds), its content on the backdrop alone. The stories viewer (`BloomSocial`) is presented that way and draws no dark backdrop of its own: the story's card unfolds from the ring over Bloom's backdrop, which fades over the whole window.
