---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- Bloom has one backdrop on Android (`bloomBackdrop` and the window's blur, a sheet's dim): the media viewer, a dialog's card (`DialogHost`) and a navigation sheet draw it in place of scrims of their own (0.92, 0.7 and 0.4 black), and a matched sheet's backdrop fades on its own (`SheetGeometry.FADE_MS`) instead of following the card's morph. `overlay_backdrop.rs` holds every overlay window to it.
