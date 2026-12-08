---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `push(href:)` and `replace(href:)` are callable outside a view (were reported): the runtime's `navigationAddress` opens the route the path names in the stack a bare `push(route)` goes to, a URL with a scheme outside the app. A `Routable` case's value the path does not hold comes from the address's query (`/search?q=x`, a deep link's too); it was always `none`.
