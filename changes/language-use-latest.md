---
package: '@oxy.so/bloom-language'
bump: patch
section: Added
---

- `useLatest(target, fields)`: writes a `@State` instance's closures again each time a render
  commits, for bloomc's refreshed `@State` callbacks (a `Mutation`'s `onSuccess:` reading a prop).
