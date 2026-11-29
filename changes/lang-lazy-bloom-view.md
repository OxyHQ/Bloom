---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- React's `lazy` of a Bloom view (`lazy { import("./Panel").then { m in ({ default: m.Panel }) } }`)
  draws the view: its loader is wrapped in the runtime's `lazyLoader`, where React called the view's
  node factory as a component and failed ("Objects are not valid as a React child").
