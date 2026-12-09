---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A screen's route values are reactive reads: on the DOM the arm of a `switch` on a reactive value reads what its pattern binds through the value while the arm holds (`case let .watch(id)` gives the screen a getter of `id`), so `RouteScreen` hands a screen that stays for another address of its case the new values, and the arm is drawn again only when the case changes.
- `@reuse` above a case of a `Routable` enum, and `@reuse struct WatchScreen: View` in file routes: a push of another address of the case over its screen is a new entry drawn by the same screen (the DOM's route table lists it as `reuses`, Kotlin's case says `routeReuses`).
- File routes take a folder whose value the address may leave off when only such values are under it: `clips/[[postId]]/[[mediaIndex]].bloom` is one route at `/clips`, `/clips/42` and `/clips/42/1`; Optional values at the end of any `@route` are left off from the last one, on the DOM and in Kotlin's route table.
