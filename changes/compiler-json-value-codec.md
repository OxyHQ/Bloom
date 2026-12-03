---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A `Codable` type's `JSONValue` field (`[String: JSONValue]`, `[JSONValue]`, `JSONValue?`) is
  free-form JSON, coded as it is: the standard library's `JSONValue.self` decodes and encodes any
  value unchanged (TS's `unknown`, Kotlin's `Any?`). On Kotlin, a derived coder passes a standard
  library decoder as a function reference (`::JSONValue__decode`) even when the standard library is
  not emitted beside the module.
