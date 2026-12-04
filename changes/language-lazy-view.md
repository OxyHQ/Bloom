---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `lazyView(load)` and `preload(view)` (`/core`): a React `lazy` component whose loader is
  memoised and shared with `preload`, its module's value drawn as a component when it is a Bloom
  view, and a failed load retried by the next one. What bloomc emits for `import lazy`; a module of its own, so a lazy boundary on an app's boot path brings only it. (Its code already shipped in 2.15.0, whose notes left it out.)
