---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `.bottomToolbar(mode)` takes the standard library's `BottomToolbarMode` (`.tabs`, `.docked`, `.hidden`, `.search(…)`,
  `.reply(…)` and its builders, `docs/toolbar-contract.md` §10), its member written alone (`.bottomToolbar(.reply(…).onSubmit { … })`).
  A screen's own bar (`.bottomToolbar(view, options)`) takes the tabs' place, and `{ tabs: true }` (a Bool, or any Bool value) keeps
  the tabs under it.
