---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `nil`, Swift's spelling of `none`, is the same value in expressions and patterns (`return nil`, `x == nil`, `case nil:`). The formatter keeps the spelling that was written, and `none` stays the standard library's. tree-sitter, the vscode grammar, highlight.js and Prism mark it as a literal. Before, `nil` was B0101 with a hint to write `none`.
