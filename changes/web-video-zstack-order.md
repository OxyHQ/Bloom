---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A `Video` is positioned again on the DOM (`video.css`), so in a ZStack it paints in its order over a layer drawn before it that paints on its own (a blurred, scaled or faded poster): Mention's Clips showed its blurred backdrop over the reel on a wide window.
