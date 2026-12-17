---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the coordinator, for OxyHQ/Peable#370: a label a case does not declare lost its value on the web and in Kotlin, so refusing it is global by design'
---

- A label an enum case does not declare (`.ok(out: out)` of `case ok(fields: …)`) is B0207, naming the case's labels. It passed
  `bloom check`, and the value was stored under the wrong label on the web and missing from the case in Kotlin.
