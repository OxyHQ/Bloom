---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom patch` refuses a view body that draws more than the store build's Bloom VM can draw yet (P043): a node or modifier its view driver doesn't perform, a hook, an embedded view or an environment read. Such a body would trap on the device. The Kotlin VM draws `Text`, `Spacer`, `HStack`, `VStack`, `.padding` and `.spacing` so far.
