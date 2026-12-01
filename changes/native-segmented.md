---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `Segmented($choice) { Option(value, label) … }` draws Bloom's segmented control as React
  Native does: a pill track of the raised fill 4dp in, its segments 2dp apart at the size's height
  (28dp at `md`) and 10dp in, the chosen one on the card's thumb (its 1px shadow beneath), which
  slides to a new choice over 200ms; the chosen label medium in the text colour, the others
  regular in the secondary text, crossfading. A press chooses an option with the selection tick;
  a drag across the track carries the thumb between segments and chooses where it lets go.
  `.style(.plain)` draws no track or thumb, `.disabled()` (the control's or an option's) dims to
  half, `.tabs()` makes it a tab list, `.label` names it, and an `Option` may come from a `for`.
