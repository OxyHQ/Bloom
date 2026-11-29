---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- A `Button.Group` and the follow toggle (`@oxy.so/bloom/media-header`'s `FollowButton`) that name no `material` take their region's, as a `Button` does: in a page's content they are not floating and keep their scope's size (`md`, 36, by default; the toggle's own default stays `sm`), and only in a floating header, a toolbar or a bar do they float. Since 23.1.0 both defaulted to the lens, so they were 44 wherever they were: on Mention's web profile, Insights + Settings were 44 beside a 36 Edit profile, and every Who to follow row's Follow was 44. `material="lens"` still floats one anywhere.
- A floating control under a fine pointer (a desktop browser, an OxyOS window) is `md`, 36, the size of every other control there, instead of 44, and the pointer hits the control itself, as Apple's pointer controls do: no invisible 44 box reaching past a floating header's edge. The primary pointer decides (`(pointer: coarse)`), so a tablet with a trackpad keeps the finger's layout. Under a finger (native, a coarse-pointer browser) it stays 44 (`FLOATING_CONTROL_SIZE`). A floating header's row is 60 under a fine pointer, 68 under a finger. Mention's floating profile header (Back, Ask Alia, Share) measured 36 under Bloom 22 and 44 under 23.10.1 on the desktop web.
