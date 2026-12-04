---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- Views mounted with the React web host inherit the active Bloom palette, including nested agent colours. Portalled controls follow changes while open. A mounted view keeps its nodes and focus when the palette changes.
- DOM views accept React elements passed into their View parameters, including placeholders and row avatars. Buttons load the paint for the styles and tones the view actually displays.
- Settings selects use 44px touch targets on touchscreens. Trailing controls in grouped rows keep their own alignment when the description wraps.
