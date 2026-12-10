---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: `.onLongPress { }` on a `Button`, `FAB`, `Row` or an engagement `Action` is the node's own hold, as on a `ListItem` and a grouped section's row: one `bloomNodePress` for all of them (Compose's `combinedClickable` with the platform's haptic, never also the press). The emitter passed it as a parameter those nodes did not have, so the Kotlin did not compile. A menu's `Item` (and any node that presses as itself, for `.onDoubleTap`) reports it as uncovered instead.
