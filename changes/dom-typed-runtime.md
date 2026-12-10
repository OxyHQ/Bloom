---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.accessibilityState(…)` given a state the view computes whole (`percent == none ? { busy: true } : { busy: false }`) sets its ARIA states and reads them again as it changes; it set none.
- A `NavigationPanel`'s stack starts from the history its host holds (`state:`), read once, as its doc says: it read a `history` option no host passes since it was renamed.
- `$unwrapped` takes any function of the value (an arm's own read), as the emitter hands it, not only a runtime getter.
- `paint-engine.generated.d.ts` declares what the bundle exports (it re-exported a module the React kit took with it), so the runtime type-checks; `portable-composer.generated.ts` is what the compiler writes today.
