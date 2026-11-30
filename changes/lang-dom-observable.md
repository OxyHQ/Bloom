---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `@Observable` without React. `Observable` now lives in the DOM runtime's directory and
  imports nothing. `@oxy.so/bloom-language`, `/core` and `/dom` all export that one class
  (re-exported, never copied), so `instanceof` and a model shared by a React screen and a DOM
  screen keep working. `/dom` adds `$observed(() => model, fields)`: a getter that subscribes a
  DOM view to the fields it reads, subscribes again when the model changes, and unsubscribes with
  the view.
