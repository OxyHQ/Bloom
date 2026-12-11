---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `Button(…).weight(.semibold)` draws on Android: the Kotlin `Button` takes the weight its label (or the texts of a `Button { … }`
  that name none) is drawn at, over its size's; the emitter already passed `weight =` and the build failed. `FollowButton`'s label
  is semibold by default through it, as the old kit's `FollowLabel`, on the web through the Button's `.weight` too.
