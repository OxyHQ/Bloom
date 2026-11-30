---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An extension's `init` is called with a defaulted parameter left out or a trailing closure
  (`QuerySpec(key: k) { signal in … }`): the call takes the `init` its labels fit, as Swift's
  does, where only one by its exact labels was found before.
- A generic `init` (or function) whose result is an expected type takes its type arguments from
  it before its closures are checked: `Box { s }` where a `Box<String?>` is expected is a
  `Box<String?>`, its closure's `String` coerced, not a `Box<String>` that fails to fit.
- A name not yet typed on the right of `==` (a closure's parameter: `p.id == id`) takes the left
  side's type, not its optional, so a later closure that types it (`(id: String)`) fits.
- `extension T: P` of a type from another file or module (a retroactive conformance) no longer
  counts as declaring `T`: the file imports `T` as it would without the extension, and a sibling's
  `T` is no second declaration (B0807).
