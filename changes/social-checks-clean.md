---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- BloomSocial checks clean, so `bloom test` runs its tests (53, the live-room tray's among them): `bloom check` failed it on four places that are no screen chrome, which now say why in the file (`// bloom:allow`): the viewer's Previous story arrow (the story before, not Back), the story's own head over the media with its close, the pager's empty page for a person far from the one in front, and the room before a shared post's card where its author placed it.
