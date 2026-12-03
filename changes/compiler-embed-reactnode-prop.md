---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `Embed(x)` where a TS component takes a `ReactNode` (Bloom's `GroupedSectionItem`'s
  `rightElement:`), alone or as `cond ? Embed(x) : none`, reaches React as one element: a TS
  component's own (`$jsx(Badge, …)`), a Bloom view's `toElement(x)`. It was
  `toElement(Embed(Embed(…)))`, whose inner `Embed` node React was handed as a child ("Objects are
  not valid as a React child"). `Embed(TSComponent(…))` in a Bloom tree is one `Embed` of the TS
  element too, never an `Embed` of an `Embed`.
