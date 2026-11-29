---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom lsp` adds two features:
  - **Rename** (`textDocument/rename`): renames a name and its references in the file. That covers a local, a parameter, or an item the file doesn't export. An exported item, or a name that isn't valid, is refused with a reason.
  - **Signature help** (`textDocument/signatureHelp`): shows the parameters of the call around the cursor, with the active parameter. A function from this file shows its declaration's header, labels included; one from elsewhere shows its type.
