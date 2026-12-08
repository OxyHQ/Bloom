---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom test` loads React's packages and the language's React root (`@oxy.so/bloom-language`) as the DOM bundle does, as the module that throws only when called, instead of whatever an installed React package is: a test whose modules reach the standard library's native bridge (`NativeBloomVideoBridge`) no longer fails to start (`Cannot find module './confirmation-host'`, `Cannot find package 'react'`). The bundle and the test share the one stub.
