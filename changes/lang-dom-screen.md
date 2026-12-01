---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer draws a page as a screen (`mountScreen`, ADR 0004), as Bloom's `Screen` and
  its floating `PageHeader` draw it on the React path: the page's fill (`.screenBackground`), one
  viewport tall at least, the document scrolling it under Bloom's own scrollbar, and a header made
  from `.title`, `.onBack` and `.backLabel` declared by any node of the view (the outer one wins).
  The header sticks to the top, its Back in a capsule of the floating material, and its scroll
  edge fades in over the first 20px scrolled; `.header(false)` draws none. Measured on the bench's
  Titled and Framed screens: 0 pixels differ from the React path (±6 per channel) at 412 and
  1280 wide, light and dark, at rest and scrolled.
