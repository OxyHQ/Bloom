---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- File routes (ADR 0010): `routes: "app"` on an `.app` or `.module` makes the files of the target's `app/` folder its routes, as Expo Router's `app/` is. `index.bloom` is its folder's address, `p/[id].bloom` is `/p/:id`, `@[handle].bloom` is `/@:handle`, `docs/[...rest].bloom` is `/docs/*rest`, a group `(shop)/` adds no segment, `_layout.bloom` is the view around its folder's screens and `+not-found.bloom` any other address; `X.web.bloom` is the same route on one platform. Each file's one non-`private` view is its screen: it names the case (`PostScreen` is `Route.post`) and its stored properties are the case's values. The toolchain writes `Routes.generated.bloom` (the `Route` enum with its `@route`s and `RouteScreen`) whenever it reads the package, so typed navigation, `href`, deep links and the DOM's and Kotlin's route tables are the hand-written form's. Mistakes are `B0850` to `B0854`, each with the fix.
- `bloom new` starts an app on file routes: a welcome `index.bloom` that says where to edit, a `+not-found.bloom` and an `_layout.bloom`.
- `@route` takes a catch-all last segment, `*rest`, the rest of the path as a `[String]` value, tried after the other routes of its rank (one at the top after every other), on the DOM and on Kotlin.
- The DOM draws `Redirect(to:)`: it puts the route the path names in place of the screen in front of its stack (it was `B0960`).
