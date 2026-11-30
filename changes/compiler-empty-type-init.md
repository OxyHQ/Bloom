---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A struct or class declared with no stored fields takes an `init` that sets nothing
  (`final class Mailer { public init() {} }`), as Swift's does, where it was B0405 "`init` ends
  before it sets `self`"; an enum's `init` still sets `self` whole.
