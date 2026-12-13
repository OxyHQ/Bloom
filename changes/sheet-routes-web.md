---
package: '@oxy.so/bloom-language'
bump: patch
section: Documented
---

- A `NavigationStack(sheets:)` route on the web is a screen of the stack in place of the one under it (kept, out of sight), at its
  address, with Back: what Expo Router's web stack draws for a `presentation: 'modal'` screen (its web `NativeStackView` shows the screen
  in front only). It was described as a gap ("the DOM has no sheet presentation of a route yet"); it is the original's web behaviour, now
  said and tested (`sheet-routes.test.ts`). A file route an original stack presents as a modal is listed in `sheets:` with any of its
  values (`sheets: [Route.deviceDetail(deviceId: "")]`), which Android and iOS present as their sheet.
