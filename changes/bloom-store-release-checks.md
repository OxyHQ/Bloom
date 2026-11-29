---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom build android --store` checks every artifact against `$BLOOM_ANDROID_CERT_SHA256`
  before it replaces anything in `.bloom/dist/android/`: a release signed with the wrong key
  fails with the last good release still there. A release with fewer ABIs
  (`BLOOM_ANDROID_ABIS`) removes the dropped ABIs' old APKs.
- `--store` is refused outside `bloom build android` without `--with-expo`: `run android
  --store` installed the app bundle with adb, and the web and Expo builds reported success
  with no store artifacts.
