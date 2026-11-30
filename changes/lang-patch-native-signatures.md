---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom patch` refuses a standard library native called at a signature the store build never calls it with (P012), such as `[Double].sorted()` in a build that sorts only `[Int]` and `[String]`, or a patched generic function at a new type. The Kotlin VM binds such natives per signature and would trap on the device. The natives it binds by hand take any signature (`abi::KOTLIN_VM_BY_HAND`).
