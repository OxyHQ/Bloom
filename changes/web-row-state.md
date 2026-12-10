---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- A `VirtualList` row keeps its `@State` when it is drawn again: the DOM writes each `@State` as `$state("name:Type", value)` (`row-state.ts`), and a row's build finds its cells again in a store the list keeps for the row's key, by name and order, so a "Show more" opened, a warning revealed or a poll read is as it was left once the row comes back near the screen. A row whose key leaves the list takes its cells with it; a state made after the row's build (a sheet it opens) is a plain signal. Outside a list nothing changes.
