---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- CI compiles every standard library view on Android (the UI bench of `compile-apps.sh`, required) and on iOS (the NativeBench of
  `ios-apps.yml`, reported while iOS work is paused), from one probe, `compiler/crates/native/scripts/StdViews.bloom`; and the Android job compiles Mention's Android
  app against the change (`scripts/check-apps-against-bloom.sh` with `ANDROID_KOTLIN_APPS`), since `bloom check` runs no kotlinc.
