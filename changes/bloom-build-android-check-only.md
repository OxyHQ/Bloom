---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom build android --check-only`: writes the Android project and compiles its Kotlin (`:app:compileDebugKotlin`), no APK. `bloom check --platform android` runs no kotlinc; this is what a CI job or a pre-push hook runs to know the app builds on Android. CI also compiles whole apps now (`compiler/crates/native/scripts/compile-apps.sh`: the examples and an app of every BloomUI and BloomSocial module), beside the goldens.
