---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Result`'s cases also go by Swift's names, `.success` and `.failure`, beside `.ok` and `.err`. They are the same cases, with the same TS shape. They make a Result (`Result.success(v)`, or `.failure(e)` where one is expected) and match one in a `switch`. A backend reads a name through `check::result_case`.
