---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the web, a screen's colour claimed while the colour engine's solver has not come yet (a profile opened from a post in the first
  seconds of a page) no longer hides the shell and the whole page until it comes: the views a claim is laid on (its panel, the shell,
  the page) keep the colour they wear until the claim's palette is there; only the screen whose colour it is waits. The solver is also
  asked for at the reader's first press or key, not only once the first screen has settled, which a feed playing a video may not do
  for seconds. Measured on a Pixel: the page was hidden about 190 ms on the first coloured profile after a load.
