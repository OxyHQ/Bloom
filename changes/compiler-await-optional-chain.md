---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `await field?.save() ?? false` compiles: as in Swift, the `await` covers the whole expression,
  so an optional chain's async call is awaited where it is and reads as `Bool?`. It was B0201
  ("expected `async Bool?`, found `Bool`") on the default, so a view handle's async method needed
  an `if let` around it.
