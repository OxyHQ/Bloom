---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- No control casts a shadow (the owner's call, ADR 0015): a Button (every style and tone, `.inverted`, `.colors`, a toolbar's over media), a
  switch's thumb, a checkbox, a radio, a select's trigger, a slider's rail, fill, thumb, dot and bubble, a filled tab, a date picker's chip and
  time field, the video scrubber's thumb, on the web, Android (the slider, the settings select, the refresh disc) and iOS (the switch, the
  settings select). The paint engine's `BUTTON_SHADOW` and `--bl-btn-sh` are gone.
- A top toolbar over media (`.tone(.onImage)`) keeps its controls' glass and the theme's ink (there is no clear material): only its edge
  goes, and a title that waits for the scroll, on the web and Android.
