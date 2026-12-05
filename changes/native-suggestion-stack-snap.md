---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `SuggestionStack` on Android rests on its folded or its open end after every gesture, in one animation: a release picks the end from
  its position and its velocity (a flick decides), a page left between the ends is taken to the nearer one, and past the opening the
  cards scroll freely. The container no longer changes height during a gesture, a card keeps its text while it is visible (its cover and
  its detail cross-fade over one ramp) and clips what it holds, so the open card no longer paints over the one beneath.
