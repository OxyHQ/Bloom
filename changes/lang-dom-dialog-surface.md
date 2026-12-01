---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The DOM runtime's controls inside a dialog paint on its panel, as Bloom's web Dialog publishes
  it (`CenteredCard`: the page's fill at level 1), not on the page behind it; their material is
  live, as the panel's is. Before, a subtle button there drew rgb(255, 245, 248) where Bloom draws
  rgb(234, 222, 228) (light), and a solid one was 4 levels off. Measured with `parity.mjs --open`
  (new: a press before it looks) at one level per channel: the bench's new DialogControls screen
  0 differences open, light and dark (25 before); AddPanel's dialog 12 → 3, the 3 its select's field
  in dark, 2 to 3 levels off. A dialog page's stylesheet is 627 B gzip larger (its rungs, only on a
  page that draws a dialog); one without a dialog, 7 B.
