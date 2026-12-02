---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `DialogHost`, the host's dialogs for the standard library's `confirm` and `alert`. An
  Android app that compiles `Dialogs` has it at its root: each awaited call shows Bloom's centred
  card (the title, the message, the buttons stacked full width, in the locale's words unless the
  caller names its own), the newest on top. Confirm answers true; cancel, the backdrop and back
  answer false; a cancelled caller's dialog closes.
