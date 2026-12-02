---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `Embed(view)` on Kotlin: a view handed in as a `View` prop is drawn where it stands, as React
  draws the element `Embed` holds (Mention's `ProfileTabBarRow`). It used to be reported as a node
  the backend does not draw. An `Embed` of a React element (a TypeScript value) is still reported.
