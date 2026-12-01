---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `await` covers the whole postfix expression, as Swift's does. In `try await api.get(…).data`,
  `await load()[0]` and `await fetch().next?.uppercased()`, the call is awaited and the member,
  subscript or method is read on its value. This was B0205 ("`async Answer` has no member `data`").
  It emits `(await api.get(…)).data` on TypeScript and the plain suspend call on Kotlin.
