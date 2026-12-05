---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `App(permissions:)` is written into the standalone Android manifest, and `App` takes
  `declaredPermissions:` (`<permission android:protectionLevel="signature">`, what the app defines for
  the apps of its signer) and `queries:` (`.package("…")` and `.provider("…")`, Android 11's package
  visibility), in the standalone and the hybrid manifests alike. An app that declares permissions
  needs `BLOOM_ANDROID_CERT_SHA256` to make a store release, so it cannot be released under a key
  that would take the names from the apps signed with the right one.
- `bloom build|run <android|ios> --target native|react-native` names the build (the standalone
  application, or the hybrid over React Native) instead of leaving it to the manifest, so
  `bloomc build android --target native --store`, the call of oxy's `android-release.yml`, works.
