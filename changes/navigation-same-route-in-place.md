---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- Another address of the route in front keeps its screen: a `replace` with the same case is the same entry at its new address (the screen's values change in place, no new screen, no fade, no scroll jump, no history step), and a push of another address of a `@reuse` case is a new entry drawn by the same screen (Back gives the values before back, each entry keeps its scroll place). The stack hands each screen a live route whose values read the entry it shows. Android does the same with the entry's route as state.
