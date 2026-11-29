---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom build android` and `bloom build android --with-expo` share `.bloom/build/android/`
  and now each takes it over from the other: the Expo build prebuilds again after Bloom's
  wrote its project there (it built Bloom's project, without Expo's modules), and Bloom's
  removes Expo's prebuilt project first (its `MainActivity` and `MainApplication`, which
  import Expo, failed the build).
- A `BLOOM_LINK` pack's path no longer reaches `Package.resolved` as a version, and
  `pack:local` removes its staging copy of the addon and the JS after every pack.
- `permissions: [.photos]` also asks for `READ_EXTERNAL_STORAGE` up to Android 12 (API 32),
  where the media permissions do not exist.
- `native: .island("ios")` (or any argument to `.island`) is an error, not an island on
  Android.
- A release build's network warm-up goes over HTTPS: release builds refuse cleartext before
  the socket opens, so the warm-up did nothing.
