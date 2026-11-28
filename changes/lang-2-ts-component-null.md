---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A TS component that draws nothing, such as expo-router's `function Redirect(props: RedirectProps): null`, is now drawn as an element (`$jsx(Redirect, { href })`). It was called as a function, `Redirect({ href })`, which ran its hooks inside the caller's render ("Rendered more hooks", "Invalid hook call") and broke string, memo and class components standing in for it. A PascalCase function of one props object returning `null`, or an element or `null`/`undefined`, is a component. Mention: mention.bloom.
