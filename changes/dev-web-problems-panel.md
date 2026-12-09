---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom dev web` lists the page's problems in a corner panel instead of a full-screen overlay, as
  Expo's LogBox does: a pill with the error and warning counts and the latest message leaves the app
  usable; a click or `Alt+Shift+E` opens the list (a sheet on a phone, a card on a wider window), `Esc`
  puts it away. It lists the compiler's errors and warnings (code, message, place, frame, help and docs
  link), uncaught errors and unhandled rejections with their stack read back to the `.bloom` lines
  (`/@dev/origin`), what an `ErrorBoundary` caught, `console.error` and `console.warn` (the same one
  again is a count) and an update that could not be applied; each entry opens in the editor, copies
  and is dismissed, and the compiler's leave when the next save compiles. The panel has Copy all
  (Markdown), filters with counts (All, Errors, Warnings, Logs), a search, Reload, Pause logs, Clear,
  Dismiss all, framework frames hidden by default, timestamps, the last build's line and the keyboard
  (↑/↓, Enter, c, Esc); it fits a phone (a sheet, actions behind More, 44 px targets) and a desktop
  (a card), and keeps its state across a reload. Shortcut labels follow the system (`⌥⇧E` on a Mac,
  `Alt+Shift+E` elsewhere), in the page and the terminal. A build that cannot start
  opens it by itself; a dev server that restarts with a failing build keeps the page running. Nothing
  of it is in a production build.
