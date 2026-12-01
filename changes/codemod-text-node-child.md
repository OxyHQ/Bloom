---
package: '@oxy.so/bloom-language-codemod'
bump: patch
section: Fixed
---

- A text's child that the file types as a React node (`meta?: ReactNode`, `ReactElement` or
  `JSX.Element`) is embedded in the text, not written as a run of text. Before, it became
  `Text(meta)`, which tsc refuses and which would draw an element as text.
