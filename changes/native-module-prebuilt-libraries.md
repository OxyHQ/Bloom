---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A native module ships prebuilt libraries: `android/jniLibs/<abi>/*.so` goes to the Android application's
  `src/main/jniLibs` (packed per ABI into the APK and the bundle), and `ios/<Lib>.xcframework` becomes a binary target
  of the iOS package that each importing module links. `bloom dev web` serves `.wasm` as `application/wasm`, so a
  binding module's WebAssembly asset loads with `instantiateStreaming`.
