---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `/=` and `%=` (Swift's). An `Int`'s `n /= k` truncates toward zero, as `n / k` does. A type's `static func /=` and `%=` are its operator functions (`T$$divAssign`, `T$$remAssign`), and without one the type's `/` or `%` applies. tree-sitter, the vscode grammar and the tmlanguage package read them; highlight.js and Prism already did.
