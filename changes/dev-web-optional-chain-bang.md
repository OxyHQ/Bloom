---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom dev web` serves a member chain narrowed present (`if a?.id != none { … a?.id == b … }`, written `a()?.id! === b()`) as JavaScript: the type eraser drops a `!` that closes an optional chain (`a?.id!`, `a?.next?.code!`, `a?.f()!`, `a?.[0]!`), which it printed as written, so the page stopped at a SyntaxError.
