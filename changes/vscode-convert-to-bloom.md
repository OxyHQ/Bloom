---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The VS Code extension's **Convert to Bloom** turns a selection of a React file (a component or JSX, with the file's
  imports) into `.bloom`: the Bloom codemod (`@oxy.so/bloom-language-codemod`) and then `bloom migrate`, which compiles
  the result before it opens beside the file, with what did not convert said at its top. It is a command, an editor
  context menu item and a refactor on the selection.
