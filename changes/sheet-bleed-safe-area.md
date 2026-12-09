---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A bleeding sheet (`BottomSheet { … }.bleed()`) at the window's foot ends its content above the device's bottom inset, as the kit's `SafeAreaSpacer` inside the scroll content: the rows scroll under the inset and the last one rests above it (Oxy's account sheet ended 34 lower on a Pixel's Chrome). Web.
