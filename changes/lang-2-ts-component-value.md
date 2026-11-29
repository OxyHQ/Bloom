---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A value typed as a TS component (`let Playground: ComponentType? = …`) is drawn as an element in a view, as an imported TS component is. It used to be called as a plain function, so its hooks ran outside a render.
