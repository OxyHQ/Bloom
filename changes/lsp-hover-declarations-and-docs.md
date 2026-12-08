---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom lsp`'s hover shows a declaration as written (`public func greeting(name: String) -> String`, `struct Card: View`)
  and its `///` doc comment, read from the file that declares it (another module's, the standard library's); a modifier's
  parameters, a token's set (`.md` of `space`, `.xxl` as `"2xl"`) and a node's kind, each linked to its section of the
  language reference.
- The VS Code extension renames across the package (F2, with the server's refusal as the message), shows signature help
  inside a call, and follows a definition the server answers with several locations.
