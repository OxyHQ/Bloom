---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A function alias's declaration (`.d.bloom.ts`) takes a React element as its view result, as a
  record's view field does (`type NestedPostRenderer = (…) => Child | ReactElement`), and its
  trailing optional parameters are TS's optional ones (`p2?: X`), so TS both builds the alias
  (a renderer returning JSX) and calls it with the arguments it wrote. A view's callback prop
  keeps its parameters required.
