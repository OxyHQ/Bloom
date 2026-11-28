---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A view that uses a view declared below it no longer throws "ZzInner is not a function" when its module loads. This covers a TS component's trailing content, `Activity(mode: "visible") { ZzInner() }`. A static tree that calls a view or function by name is built once at module scope only when that name is declared before it. Mention: RightBar.bloom.
