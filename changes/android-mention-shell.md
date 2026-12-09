---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android draws a `TopToolbar` where it is written (`.inPage()`, a sheet's own bar, a function that returns the screen's),
  and a screen's `.topToolbar(toolbar())` from such a function; `.testID` and `.safeArea(false)` on the bar.
- `AiChatShell`'s `rail` and `railWidth` (the docked sidebar's narrow form), `paneGap` and `pageMaxWidth` (the docked page's
  room and widest, the column and the page centred together), as the DOM's `chat-shell.ts`, on Android.
- `.bottomToolbar(footer, { scope: "panel" })` on a view value, and a held view as a bottom toolbar; `AvatarGroup`'s
  `.layout(.cluster)` (the runtime drew it, the emitter refused it); a `return` after an `async let` in a nested block of a
  function that returns nothing.
