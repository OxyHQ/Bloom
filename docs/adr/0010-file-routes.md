# ADR 0010: File routes, the app's screens from the files of a folder

- **Status:** accepted. Built for the DOM (web) and Kotlin (Android). SwiftUI compiles the generated enum and screens, but its route table reads a case
  by its name and values, not its `@route`, so addresses there (and the catch-all's) wait for that table.
- **Resumen (es):** una app de Bloom puede declarar sus rutas con archivos, como Expo Router: `routes: "app"` en su target, y cada archivo de
  `Sources/<App>/app/` es una pantalla (`index.bloom`, `p/[id].bloom`, `[...rest].bloom`, grupos `(tabs)/`, `_layout.bloom`, `+not-found.bloom`). El
  compilador escribe con ellos el mismo `enum Route` con sus `@route` y la misma vista `RouteScreen` que hoy se escriben a mano, así que
  `push(Route.p(id: "1"))` sigue tipado y no hay un segundo router. Las dos formas siguen valiendo; un proyecto usa una.
- **Builds on:** the typed routes of `NavigationStack` (`docs/bloom-stdlib.mdx`, Navigation: `Routable`, `@route`, `@redirect`), platform files
  (`docs/bloom-lang-spec.mdx`), [ADR 0004](0004-leaving-react.md) (the DOM renderer).

## Why

A pure Bloom app lists its screens three times: a case of `enum Route` (with its `@route`), an arm of a hand-written `RouteScreen` switch, and the screen's own
file. Mention's `App.bloom` is 200 lines of that. Expo Router showed the better shape: the folder is the list. Adding a screen is adding a file.

## Decision

**A target opts in with `routes:` in `Package.bloom`, and the toolchain writes the target's `Route` enum and `RouteScreen` view from that folder.** The
generated code is ordinary Bloom, so every backend reads it as it reads the hand-written form: one router, one route table, one checker.

### Where the folder lives

`.app("Shop", routes: "app")` (or `.module("ShopApp", routes: "app")`, or `Module(routes: "app")`): a subdirectory of the target's own directory, so
`Sources/Shop/app/`. Why there, and why declared:

- The routes belong to the module that exports `Route`: the shell of another module (`import ShopApp`) draws `RouteScreen` as it does today.
- The package root's `app/` already means something: the React target's Expo Router folder (Mention keeps one, with `.tsx` and `.bloom` files). A folder
  inside a module can never be taken for it.
- Declared, not guessed: a project uses one form, and a target without `routes:` reads exactly as before.

### The files

| File | Address | Case |
|---|---|---|
| `index.bloom` | its folder's (`/` at the top: the stack's root) | the screen's |
| `settings.bloom` | `/settings` | |
| `p/[id].bloom` | `/p/:id` (a value) | `p(id: String)` |
| `@[handle].bloom` | `/@:handle` (a literal prefix and a value) | |
| `docs/[...rest].bloom` | `/docs/*rest` (the rest of the path, one or more segments) | `rest: [String]` |
| `clips/[[postId]]/[[mediaIndex]].bloom` | `/clips`, `/clips/:postId`, `/clips/:postId/:mediaIndex`: values the address may leave off, the last first (a file, or a folder with only such values under it) | `clips(postId: String?, mediaIndex: Int?)` |
| `(tabs)/home.bloom` | `/home`: a group adds no segment | |
| `_layout.bloom` | none: the view around every screen of its folder | |
| `_tabs.bloom` | none: the same view, kept while the stack moves between its folder's screens (its tabs) | each tab's case gets `@tab` |
| `+not-found.bloom` | any address no other route names (`/*path` under its folder, tried last) | |
| `p/[id].web.bloom` | the same route on one platform (`.web`, `.native`, `.android`, `.ios`) | |

Any other name that starts with `_` or `+` is an error (B0850). Folders may be dynamic too (`p/[id]/likes.bloom` is `/p/:id/likes`).

### What a route file declares

**One screen: the file's one non-`private` view.** Its helpers are `private`.

```swift
// Sources/Shop/app/p/[id].bloom
struct PostScreen: View {
  let id: String              // the path's [id]
  let ref: String?            // not in the path: the address's query (?ref=…)
  var body: some View { Text("Post \(id)") }
}
```

- **The case is named by the screen**: its name without a `Screen` suffix, first letter lowercased (`PostScreen` is `Route.post`, `P` is `Route.p`). The
  module's namespace already makes screen names unique (B0807), so two files can never claim one case, and a migrating app keeps its case names
  (Mention's `notifications` is served at `/activity`).
- **Its values are the screen's stored properties without a default**, in order, labelled by name (a property with a default keeps it). Every `[name]` of
  the path is one of them (B0852); the others are the query, an Optional one may be left off, as `@route` already reads it. Their types are what `@route`
  takes (text, numbers, `Bool`, an enum with raw values) and `[String]` for a catch-all.
- **A query value's name** is its property's, unless `@query("…")` names it (added 2026-12-13): `@query("screen") let startsAt: String?` reads and
  writes `?screen=`, so any name an address uses is readable, one that is a keyword of the language (`screen`, `type`, `default`, `from`) or no
  identifier at all (`redirect-uri`) included. Its case's `@route` names it after a `?` (`@route("/login?screen=:startsAt")`, `name=:label` joined by
  `&`), which a hand-written enum writes the same way. A path value never takes one, two values never read one name (B0852), and a tab's address has no
  query. The DOM's navigator reads and writes the query under that name; Android's and iOS's tables read it under that name from a deep link and
  `push(href:)` (their `href` is the path alone).
- **A redirect** is a screen whose body is `Redirect(to: "/")` alone, as in Expo: its case gets `@redirect("/")`, so the DOM leaves no entry for it, and
  Android draws the `Redirect`.
- **`@reuse struct WatchScreen: View`** gives its case `@reuse`: the screen stays for every address of the route. Another address of it pushed over it (the
  next video, a suggestion) is a new history entry, Back gives the address before back, and the same screen draws it with the new values (its player stays,
  in full screen too). Without it, a push of another address is a screen of its own over the one before (a native stack's). A replace with the same route
  keeps the screen for any route (Clips following the reel in front). The screen reads its values where it uses them (`.task(id: id)`), which is what a
  screen does on every backend: the DOM hands it a live route and its arm of `RouteScreen` reads the values through it; Compose passes the new values to
  the same composables (`docs/panel-navigation.md`).

### Typed navigation

The toolchain writes `<target>/Routes.generated.bloom` on every check and build (and the language server's load), only when it changes:

```swift
// Generated by bloom from app/ (file routes, ADR 0010): written on every check and build, never edited.
public enum Route: Routable {
  case home
  @route("/p/:id")
  case post(id: String, ref: String?)
}

public struct RouteScreen: View {
  public let route: Route
  public var body: some View {
    switch route {
    case .home: RootLayout { HomeScreen() }
    case let .post(id, ref): RootLayout { PostScreen(id: id, ref: ref) }
    }
  }
}
```

So `push(Route.post(id: "1", ref: none))`, `href(…)`, `NavigationLink(…)` and deep links are what they are today. The app draws the stack once, where it
chooses its tabs, sheets and action, exactly as with a hand-written enum:

```swift
public struct App: View {
  public var body: some View {
    NavigationStack(root: Route.home) { route in RouteScreen(route: route) }
  }
}
```

The file is git-ignored by `bloom new` (it is rebuilt from the folder); committing it is harmless. Declaring `Route` or `RouteScreen` by hand in a target
with `routes:` is B0807.

### Layouts

`_layout.bloom` declares one non-`private` view with `let content: View`: the screen it is drawn around. Layouts nest by folder, the outer folder's first
(`app/_layout.bloom` around `app/(shop)/_layout.bloom` around the screen), and a group is how a set of routes shares one without a path segment. A layout
is drawn inside the stack, around each screen, as Expo's layout with `<Slot/>` is; the navigator itself (stack, tabs, sheets) stays `NavigationStack`.

### Tabs (`_tabs.bloom`, 2026-12-09)

A screen whose tabs are addresses (a profile's `/@ada` and `/@ada/media`, as Expo's nested layout with top tabs) declares them with a folder: its
`_tabs.bloom` is the view around them, its screens (and those of the folders under it) the tabs. The view takes `let content: View` (the tab in
front) and may take its folder's address values (`let username: String` in `@[username]/`).

- Each tab's case gets `@tab("/@:username")`: the address of the screen whose tab it is. Two routes whose tab addresses are the same once their
  values are filled in are tabs of one screen, and the stack moving between them keeps that screen: each tab is still an entry (the address,
  Back, a link and a reload are each tab's), but the view around them stays, and `TabContent(of: route) { tab in … }` draws the tab in front again.
  The DOM keys the screen by its tab address (and skips the toolbars' transformation, its screen being the same); Android changes the entry's
  route in place (`routeTabOf`), Back returning to the tab before first.
- The generated `RouteScreen` draws the tabs' cases in one arm (the view must not be a different branch per tab, or Compose would compose it
  again), the tabs view's values read from whichever tab the route is, and the tab in front by a view of its own.
- The tab that comes in slides from the side of the strip's move on the web (`Tabs` notes it), the views it shares with the tab before (moved, not
  drawn again) staying still; on Android it fades in over the one before, whose list header (drawn alike by both) does not move.
- Swipe between tabs is not part of it: the original's routed strips had none (the profile's turned it off: its strip scrolls sideways).

### Catch-all

`@route` gains `*name`, a whole last segment holding the rest of the path (`[String]`, at least one segment). A pattern ending in one is tried after the
patterns of its rank, and one that starts with one (`/*path`, a top-level `+not-found`) after every other. The hand-written form takes it too.

### Diagnostics

| Code | Means |
|---|---|
| B0850 | a file of the routes folder that is not a route (an unknown `_`/`+` name, a bad segment, no screen or more than one, alternatives with different screens), or the folder is missing |
| B0851 | two files at one address (`p/[id].bloom` and `p/[slug].bloom`), or two screens naming one case (`Post` and `PostScreen`) |
| B0852 | a path value the screen does not take, a catch-all that is not `[String]`, a value at `/`, or a prop no address can carry (a closure) |
| B0853 | a `_layout.bloom` without `let content: View`; a `_tabs.bloom` without it, with a value its folder's address does not hold, beside a `_layout.bloom` or inside another tabs folder |
| B0854 | no route at `/` |

Each names the file and says what to write.

## Consequences

- The route table, `href`, deep links, the DOM's navigator and the Kotlin `RouteTable` are unchanged except for the catch-all: the files lower to the
  hand-written form.
- `bloom new` starts an app on file routes: a welcome `index.bloom`, a `+not-found.bloom` and an `_layout.bloom`.
- The DOM draws `Redirect(to:)` (it had no implementation): a redirect file is the same everywhere.
- The Kotlin build compiles one file of a set of platform alternatives (`.android`, else `.native`, else the default), as the checker reads them; it
  compiled them all before, which declared a name twice.
- Pending: SwiftUI's addresses (above); sheets declared by a group's layout (today they are `NavigationStack`'s arguments; tabs that are routes are
  `_tabs.bloom`); a `+not-found` per folder is accepted but only the top one is tried last.
