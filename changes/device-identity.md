---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`Device.current`'
---

- `Device.current` (`Device.bloom`): what the app runs on, typed and read once, so an app never reads a user agent string itself:
  its `platform` (`.web`, `.android`, `.ios`), its `os` (`OperatingSystem`: `.android`, `.ios`, `.ipados`, `.macos`, `.windows`,
  `.linux`, `.chromeos`, `.other`) and `osVersion`, the device's `model` on Android (`Build.MODEL`, "Pixel 10 Pro") and iOS
  ("iPhone", "iPad"), and on the web the `browser` (`BrowserIdentity`: `family` `.chrome`, `.edge`, `.firefox`, `.safari`,
  `.samsungInternet`, `.opera` or `.other`, and its major `version`), from Client Hints where the browser has them, else its user
  agent string. `OperatingSystem.displayName` and `BrowserFamily.displayName` are their names as people write them ("Chrome on macOS"). An iPad
  asking for desktop pages is iPadOS; macOS and Windows have no version in a browser (both freeze it).
