---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The reveal drawer's card frame (its gap and its curve) eases with the slide (200 ms, ease-out) instead of changing at once: the pane's state is two typed lengths (`@property --bl-chat-frame-gap`, `--bl-chat-frame-radius`) that it transitions with its transform, margin and radius, so the sticky toolbar of a scrolled page, held at the frame's gap, no longer jumps 12 when the drawer opens or closes. CSS only, nothing measured.
