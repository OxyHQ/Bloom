---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- `native: .island` modules are **experimental** until #1067 lands and `bloom-native` ships in the compiler's platform packages. No published compiler has a native backend yet, so `bloom build android` with islands needs `BLOOM_NATIVE` set to a `bloom-native` binary. The toolchain and native-runtime docs say so.
