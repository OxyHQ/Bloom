---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.onDismissed { … }` runs once a presentation has gone, its exit finished, however it was closed (a button, the backdrop, Escape,
  Back or a pull, the handle, the app setting the binding false), and once: on a `Dialog` wherever it presents (`.presented`,
  `.dialog($open, …)`, `.presentAt`) and now on a sheet's `BottomSheet` (`.sheet(open) { BottomSheet { … }.onDismissed { … } }`),
  on the web, Android (after the sheet's leave or the side sheet's and the card's 280 ms out) and SwiftUI (after the backdrop's fade,
  the full-screen cover's own `onDismiss`). Reopened before it has gone, or taken away with its view while up, it never ran.
  SwiftUI's `Dialog` ran it as soon as its binding turned false, before the sheet had left.
- BloomUI's `SettingsDialogState.close(then:)`: closes the settings dialog and runs the action once it has gone (Oxy's account center
  from "Manage your Oxy account"), in place of a guessed delay; with no dialog up (a native host's settings screen) it runs at once.
