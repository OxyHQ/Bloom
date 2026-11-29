---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `await` at an expression's start covers the operators to its right: `await one() + two() * 3` awaits both Bloom async calls, each where it is. Before, the second was B0201 (`async Int` where `Int` was expected). To the right of an operator, `await` covers its operand only. An `await` covering no async call is B0215. **CheckResult:** `implicit_awaits`, `covering_awaits`.
