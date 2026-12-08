---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A top toolbar's item that appears or leaves with its context (an `if` in `.toolbar { … }` or `.toolbarLeading { … }`) plays the change, as the old kit's ScaleAndFadeIn and ScaleAndFadeOut did: it grows in from 0.7 and fades in, or shrinks to 0.7 and fades out in its place and out of reach, over 300 ms on `cubic-bezier(0.455, 0.03, 0.515, 0.955)`; a screen's first build plays nothing. On the web any branch in the toolbar's rows (or a button group of them) plays it (`presence` in the runtime's core); on Android an `if` with a plain condition and no `else` written directly in the slot is drawn in `ToolbarItemPresence`, its leaving item a picture of its last frame.
