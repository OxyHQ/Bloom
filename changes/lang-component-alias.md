---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A value typed by a TS alias of a component type (`type NameComponent =
  React.ComponentType<NameProps>`, a prop `let NameComponent: NameComponent`) is drawn where it is
  called (`$jsx(NameComponent, …)`), as a value typed `ComponentType` itself is, where it was called
  as a function: a `memo(…)` or `forwardRef(…)` component is not callable ("is not a function"), and
  a function component's hooks ran in its caller.
