# ADR 0012: `bloom.json` and modules by folder, an app laid out as an Expo app is

- **Status:** accepted. Built in the compiler, the toolchain (`bloom check|build|dev|ir|test`, the native host, the language server) and `bloom new`.
  `Package.bloom` keeps working: a package has one of the two.
- **Resumen (es):** el manifiesto pasa a ser `bloom.json` (JSONC con `$schema` publicado) y solo dice lo que Bloom no puede deducir: la app (id, nombre,
  versión, iconos, splash, esquemas, enlaces, permisos, plataformas) y las dependencias externas. Los módulos son las carpetas (`components/Feed` es
  `import Feed`), sus dependencias salen de los `import`, las rutas son `app/` (el enum `Route` se genera en el módulo `Routes`), los archivos de plataforma
  van por sufijo, los tests son `*.test.bloom` junto al código, los recursos `assets/` y las traducciones `locales/`.
- **Builds on:** [ADR 0002](0002-swift-grade-language-and-toolchain.md) (modules, the manifest), [ADR 0010](0010-file-routes.md) (file routes).

## Why

Mention's `Package.bloom` is 150 lines: every module listed with the modules it depends on (which its files' imports already say), `nativeExclude:` lists,
test targets that repeat the module they test, and a `routes:` to point at a folder. Two pull requests that add a module conflict in it, and a new import
fails until the list is edited. An Expo app says none of that: its folders are its structure. The manifest should hold only what a folder cannot.

## Decision

### The manifest

`bloom.json` at the package's root, JSON with `//` and `/* */` comments and trailing commas, validated by its JSON Schema
(`compiler/schema/bloom.schema.json`, published with the compiler and named by `$schema`; the VS Code extension maps it):

```jsonc
{
  "$schema": "https://unpkg.com/@oxy.so/bloom-language-compiler/schema/bloom.schema.json",
  "name": "Mention",
  "app": {
    "id": "org.mention.app", "version": "2.2.0", "build": 2002000, "displayName": "Mention",
    "schemes": ["mention"], "icon": "assets/images/mention-icon.png", "splash": "#0B0B0F",
    "permissions": ["camera", "microphone", "android.permission.SYSTEM_ALERT_WINDOW"],
    "queries": [{ "provider": "so.oxy.commons.identity" }],
    "platforms": { "android": 26, "ios": 17, "web": true },
  },
  "dependencies": {
    "Bloom": "3.0.0",
    "BloomUI": { "path": "../../../Bloom/ui" },
  },
}
```

- `name` (required): the package's name and its app target's.
- `platforms`: the platforms the package builds for, in `app.platforms`' forms. A library says them here and stays a library (oxy's OxyCore is
  `["android", "web"]`); an app says them here or in `app`, not both. A `--lib` build refuses a platform its library does not list, and an app's build
  one a `path:` dependency does not.
- `app`: every field of `App(…)` (`docs/bloom-toolchain.mdx`), plus `platforms` (`{ "android": 26, "ios": 17, "web": true }` or `["android", "web"]`).
  `permissions` takes the short names (`"camera"`) or Android's; `queries` takes `{ "package": … }` and `{ "provider": … }`; `adaptiveIcon` is an object.
- `dependencies`: Bloom packages by name, a version (`from:`) or `{ "from" | "exact" | "path", "npm" }`.
- `bindings`: binding modules, `{ "Sentry": "@sentry/react-native@6.2.0" }`, their files in `bindings/<Name>/`.
- `modules`: what a folder cannot say of its module, by name. Today one setting: `{ "FeedIsland": { "native": "island" } }`, `Package.bloom`'s
  `native: .island`. A name no folder gives is B0816, with the closest one.

The values go through `Package.bloom`'s own evaluator, so both forms check the same things, and each error points at the JSON value it is about. An Expo
adoption (`adopt:`, `stopgaps:`) stays a `Package.bloom` feature. A package with both files is B0817.

### Modules are folders

- Every top-level folder of the package that holds `.bloom` files is a **source root**, except `app/`, `assets/`, `locales/`, `public/`, `bindings/`,
  `node_modules/`, `android/`, `ios/` and dot folders.
- Each **immediate subfolder** of a source root is a module named after it in PascalCase (`components/Feed` is `Feed`, `lib/post-card` is `PostCard`),
  with all its subfolders. The **loose files** of a source root are the module named after the root (`state/*.bloom` is `State`).
- The package's **loose files** (beside `bloom.json`) and `app/` are the app target (named `name`); a package with no `app` and no `app/` is a library, and
  its loose files are the module `name`.
- Two folders that give one module name, or a folder that gives no name, are B0813, naming both folders. Names stay unique because the namespace is flat:
  `import Feed` reads the same in every file.
- `modules/<Name>/` with `android/` or `ios/` beside its `extern native` interface is a native module (Expo's local modules).

Why one level: it keeps names short and imports readable (`import Feed`, not `import ComponentsFeed`) while a module may still have folders of its own.

### Dependencies are imports

A target depends on the modules its files import (`import Feed`, `import Mention.Feed`), on a package dependency it imports by name, and on the package
dependency that has a module it imports (`import OxyDeviceSession` is a dependency on `OxyCore`). Imports under any `#if` count: a module's dependencies are
what any platform's build of it imports. A cycle is B0805 and lists each step with the file whose import makes it. There is no `dependencies:` to keep.

### Routes are `app/`

`app/` is the app's file routes ([ADR 0010](0010-file-routes.md)) with nothing to declare. The toolchain writes the `Route` enum into the module **`Routes`**
(`.bloom/routes/Routes/Route.bloom`), so any module navigates with types (`import Routes`, `push(Route.post(id:))`), and `RouteScreen` with the app's root view
`App` into the app (`.bloom/routes/Screens/RouteScreen.bloom`). Both are under `.bloom/`, so the package's tree holds only what people write.

- A **top `app/_layout.bloom` without `let content: View`** is the app's root view, as Expo's root layout is: it draws the shell and the stack itself
  (`NavigationStack(root: Route.home, tabs: …) { route in RouteScreen(route: route) }`), and `App` draws it. With `content` it is drawn around each screen,
  and `App` is the stack. A file of the app that declares `App` (or `<Name>App`) itself keeps it.
- **`[[name]]`** is a value the address may leave off, its last segment: `app/@[username]/[[tab]].bloom` is `/@:username/:tab`, `/@ada` and `/@ada/media`,
  one case `profile(username: String, tab: String?)`. The value is Optional (B0852 otherwise). Every package with file routes takes it.

### Platforms, tests, assets, translations

- **Platform files** by suffix: `X.web.bloom`, `X.native.bloom`, `X.android.bloom`, `X.ios.bloom`; a build takes its own, then `.native` on Android and
  iOS, then `X.bloom`. They replace `nativeExclude:` (a web-only file is `X.web.bloom`).
- **Tests sit beside the code**: `Feed.test.bloom` is a test file of `<Module>Tests`, the test target beside its module, which shares its folder; the module
  leaves its test files out. A test file imports what it tests, as any module does.
- **Assets** are `assets/`: its fonts and pictures are packed (`fonts:`, `resources:`) unless `app` names its own; the icon and splash are not.
- **Translations** are `locales/<lang>.json` in i18next's form (nested keys, `{{name}}`, `k_one`/`k_other`), which Bloom reads as its catalogs: the checker's
  keys (B0840), the web's and Android's registered catalogs. `Resources/Localizable/` is still read when it is there, so no app needs a generator.

### Build configuration (built, 2026-12-15): the first piece of build variants

An app's values that differ by build (the API it talks to: a local backend in a debug build, production in a release
build) were literals in its code, and a debug build reached production. `bloom.json` takes `config`, the app's only:

```jsonc
"config": {
  "api": { "debug": "http://localhost:4140", "release": "https://api.example.com" },
  "supportEmail": "help@example.com",
}
```

- A value is a string, a number or a flag, the same in every build, or `{ "debug": …, "release": … }`, one per build.
- The toolchain writes the module `BuildConfig` from it (`.bloom/config/BuildConfig/BuildConfig.bloom`), as it writes
  `Routes` from `app/`. It is a struct of `public static let`s whose per-build values stand under `#if DEBUG`, so the
  web, Android and iOS compile the value of their build with nothing of their own, and `bloom check` checks both.
  Code reads `BuildConfig.api` after `import BuildConfig`.
- **No build ever takes another build's value.** A key with one build and not the other, two builds of different
  types, a name that is no constant or a library's `config` is B0818. A library is compiled into an app's build: the
  app reads its `BuildConfig` and hands the library what it needs (a host's parameter), so there is one `BuildConfig`
  per build.
- **Choose the build when generating the sources.** On Android and iOS, `bloom build`, `bloom run` and
  `bloom build … --generate` take the debug values by default, as does `bloom build android --check-only`.
  `--release` and `--store` select release values. The development route recorder is independent of this choice.
  Regenerate for the intended mode before invoking Gradle or Xcode by hand. Changing only their build
  configuration cannot change a constant already compiled from Bloom. A local HTTP server can be declared in
  `app.debugCleartextHosts` so the release omits its exception.
- **Variants slot in here.** A variant below is one more name beside `debug` and `release` in a value's object
  (`"api": { "debug": …, "release": …, "store": … }`), written into the same file as one more `#if STORE` branch.
  `config` is the one mechanism for per-build values; variants add names, not a second mechanism.

### Build variants (proposed, not built)

Gemies ships a store build without its preview module, and `DEBUG` is the only build flag a `.bloom` file can test today. The design, for when it is built:

- `bloom.json` names the variants: `"variants": { "store": { "flags": ["STORE"], "exclude": ["Preview"] }, "preview": { "flags": ["PREVIEW"] } }`.
  `flags` are conditions `#if STORE` reads beside `DEBUG` and `os(…)`; `exclude` names modules (folders) the variant leaves out of the build.
- `bloom build android --variant store` (and `bloom run`, `dev`, `ir`, `abi`) picks one; with none, no flag is set and nothing is excluded, as today.
  The Android build adds the variant to the application's build type name and its OTA runtime (`<version>-store`), so a patch for one variant never
  lands on another.
- A module a variant excludes cannot be imported by what the variant keeps: the import is B0802 for that variant, naming the variant, so a preview
  hook in the app is written `#if PREVIEW import Preview #endif` (imports under `#if` already count for the graph, above).
- `bloom check` checks every variant's graph (each a set of flags and modules), as it checks every platform's.

Why not platform-file suffixes (`X.store.bloom`): variants cross platforms, and a whole module (the preview's screens, its dependencies) is what a
store build leaves out, not single files.

## Consequences

- An app's manifest is the app's identity and its external dependencies; adding a module, an import, a route or a test touches no manifest.
- The graph depends on every file's imports, so a package's read is cached on its files' stamps (each file's imports are read once per change).
- `bloom add` and `bloom bind` say what to add to `bloom.json` rather than edit it.
- `bloom init --adopt` (an Expo app's hybrid adoption) still writes `Package.bloom`.
