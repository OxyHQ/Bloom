---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `switch (a, b)` over a tuple, with tuple patterns (`case (0, true):`). Before, it was read as a call of something named `switch`; a call of that name is still written without the space (`switch(x)`).
- Swift's range patterns: `case 0..<50:`, `case 50...89:`, `case 90...:` and `case ..<0:`, also in `if case 0.0..<1.0 = x`. Each is tested against its bounds in place. `bloom fmt` and tree-sitter (`range_pattern`) read them. **AST:** `PatternKind::Range`.
