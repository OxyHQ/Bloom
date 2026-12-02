---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The Kotlin backend settles a platform variant at compile time: `.when("native") { v in … }`
  (or `.android`) adds its modifiers to the view in their place in the chain, and `.web` or `.ios`
  drops them. It no longer passes them as an argument named `when`, which did not compile. A
  variant on a `Bool` (`.when(on) { v in v.padding(.md) }`) applies its layout while the `Bool`
  holds; its paint (`.background`, `.foregroundStyle`) is reported as not covered yet. A condition the view settles as it renders (`.pressed`, `"dark"`, a
  breakpoint) is reported as not covered yet. So is a token the checker has not typed inside a
  variant, which would otherwise reach Kotlin as a plain string.
- `.aspectRatio(1)` passes a `Double` on Kotlin (`1.0`; an `Int` value converted), not a `Long`.
