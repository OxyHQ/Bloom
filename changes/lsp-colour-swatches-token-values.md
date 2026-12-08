---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom lsp` serves colour swatches (`textDocument/documentColor`) for the colour roles written as tokens
  (`.foregroundStyle(.primary)`, `.background(.card)`), in Bloom's own palette and the editor's scheme
  (`initializationOptions.colorScheme`), and shows a token's value on the web in its hover and completion (`.md` of
  `.padding` is 12 px, `.primary` its light and dark colours), read from the DOM runtime's generated scales and fallback
  palette. The VS Code extension draws the swatches.
