---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- An Android build that is not a store release carries one ABI's native libraries, not all four's (and the obsolete ones some libraries still
  ship): `bloom run android` and `bloom dev android` the device's (`ro.product.cpu.abilist`, asked before the build), `bloom build android` and
  `--release` arm64-v8a, or what `BLOOM_ANDROID_ABIS` names. A live audio room's WebRTC is 7 to 17 MB of native code per ABI: Mention's APK
  goes from 67 MB to 27 MB. `--store` still builds all four.
