---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `Self` in a protocol now means the conforming type. In a protocol extension's signature, `func doubled() -> Self` on a `Size` gives a `Size`, not an `any P`. In a requirement, `func with(…) -> Self` read through a `T: P` gives a `T`, and the witness's TS type writes it as `Self` rather than `unknown`. A requirement's `Self` result read through an `any P` stays untyped for now.
