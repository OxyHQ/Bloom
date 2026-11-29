---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `Screen` (or `Layout`) built as a value in its file (`Suspense(fallback: Loading())`) is
  mounted as an element (`Embed($jsx(Loading, {}))`), never called: a screen is a React component
  whose hooks are the router's, and a static node built from it was hoisted to module scope,
  where its hooks ran as the module loaded ("Invalid hook call"). It is bound to its name, and
  still its file's default export.
- A modifier of children (`.toolbar(a, b)`, `.toolbarLeading(a, b)`) checks each argument, the
  second and later ones too: they were left unchecked and emitted `undefined` for their callees.
