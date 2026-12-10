---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.help("…")` on any view (SwiftUI's `.help`), on the DOM and Android: what the view does, in a tooltip and as its description. The DOM shows the bubble after the pointer rests 500 ms or at once for the keyboard's focus (never for a touch), hides it on leave, press, blur and Escape, keeps it in the top layer (`popover="manual"`) and describes the view with it (`aria-describedby`, `help.ts`); Android shows it while a finger holds the view past the long-press time, the hold never pressing the view, and says it as the view's state description (`bloomHelp`, `Help.kt`).
