# Bloom for Visual Studio Code

Bloom, the language by Oxy: a Swift-like language for apps on iOS, Android and the web, written
in `.bloom` files and compiled by the Bloom compiler to the Bloom UI kit. This extension adds
`.bloom` support to VS Code and to editors that install from Open VSX.

## Features

- **Syntax highlighting** for Bloom 2.0 (structs, views, `@State`, `switch`, `guard`,
  `async`/`throws`, string interpolation, `"""` strings) and for 0.x files.
- **Diagnostics** as you type: the compiler's own errors and warnings, each with its `B` code.
- **Hover**: a declaration as written (`public func greeting(name: String) -> String`) and its `///` doc
  comment, from the file that declares it (another module's, the standard library's); a modifier's
  parameters, a token's set (`.md` of `space`) and a node's kind, each linked to its section of the
  reference; else the type the checker found.
- **Go to definition** into this file, another module, the standard library (`.bloom/std/`) and a TS
  declaration; **find all references** and **rename** (F2) across the package for a name other files
  see (a `public` one, or any of a module's own); **signature help** inside a call.
- **Completion** everywhere a name, a member or a token goes (below).
- **Quick fixes and refactors** (the light bulb, `Cmd+.`), below.
- **Formatting**: the layout of `bloom fmt`, on Format Document and on save (below).
- **Snippets** for the 2.0 forms: `view`, `state`, `binding`, `func`, `async throws`, `switch`,
  `guard let`, `if let`, `do`, `for`, `enum`, `struct`, `protocol`, `extension`, `@Observable`,
  `test` and `Task`.
- Comment toggling, `///` doc comments continued on Enter, bracket matching and auto-closing
  (including `"""`), and indentation that follows `{`, `}` and `case`.

Diagnostics, hover, definitions, references, completion and formatting come from the Bloom
language server, `bloom lsp` (`bloomc lsp` is the same program), which the extension starts for
you.

## Completion

- **Tokens** after `.` in a modifier's or a stack's argument: `.padding(.md)`, `.padding(.horizontal, .lg)`,
  `.foregroundStyle(.muted)`, `.font(.headline)`, `.frame(maxWidth: .full)`, `VStack(alignment: .leading, spacing: .sm)`,
  each set in its own order (`xs`, `sm`, `md`…) with the token it compiles to (`xxl` is `"2xl"`); inside a 0.x
  string too (`.padding("md")`).
- **Icons** where a glyph goes: `Icon(.heart)`, `.icon(.robot2)`, `Label("Likes", icon: .heart)`,
  `Tab(…, icon: "home")`, each with its glyph (`RiHeartLine`).
- **Routes**: `Route.` lists the cases with their values and inserts them to fill in (`Route.p(id: ▢)`),
  from the file routes of `app/` or a hand-written `Routable` enum.
- **Names of the package's other modules**: a public view, type or function of a module the file does
  not import is offered from its first letter, and choosing it adds the `import`.
- **Pictures** in `Image("…")` (the files of `assets/`, or `Resources/`), and **string keys** in
  `String(localized: "…")`, each with its text in the base locale.
- What is in scope (locals, parameters, the module's and the standard library's names), a value's
  members after `.`, the expected enum's cases after a bare `.`, the nodes and the keywords.

## Colours and token values

- A **colour role** written as a token (`.foregroundStyle(.primary)`, `.background(.card)`,
  `.border(.border)`) shows its swatch: the colour of Bloom's own palette in your editor theme's
  scheme (light or dark), so the colour an app's own preset paints may differ.
- **Hover** a token for what it is on the web: `.md` of `.padding` is 12 px, `.lg` of `.corner` 16 px,
  `.primary` its light and dark colours. Token completions show the same values.

## Translations

- A **string key** in a `.bloom` file (`String(localized: "home.title")`, `Text("home.title")`) shows its
  base text beside it (`= Home`); its tooltip lists every locale's text and the locales that miss it.
- A key the code reads that a locale misses is a warning where it is read (the compiler's B0842),
  with a quick fix that adds it to those catalogs with the base text.
- In the **catalogs** themselves (`locales/*.json`): the base catalog's keys that a locale misses are
  marked on their line, the catalog that misses them says how many at its top, and a key only a
  locale has (no code reads it) is marked faintly.

## Quick fixes and refactors

- A diagnostic's own fix (a misspelt modifier or token, a deprecated name) is its preferred fix.
- **Add `import X`** for a name another module of the package declares `public` (B0202).
- **B0508** (`.margin`, `.offset`, `.position`, `.zIndex`): a `.margin` becomes the view's outer `.padding`
  when that is the same space, that is, when nothing after it in the chain paints or reads the box and no
  press, hover or gesture covers the view (a negative or `auto` margin is left alone); `.zIndex` can be
  removed (a later view is drawn over an earlier one). An `.offset` or a `.position` has no mechanical
  rewrite: where the view goes is a layout to write (a stack's `spacing:`, `.padding`, a `ZStack` layer).
- **Translations**: a key missing from the base catalog (B0840) is added there with its `defaultValue`;
  a key missing from other locales (B0842) is added to each with the base text, to translate.
- **Extract to locales/en.json** on a string literal (Refactor, `Ctrl+Shift+R`): the text becomes
  `String(localized: "home.goToTheFirst", defaultValue: "Go to the first screen")`, keyed after its view
  and its first words, and the key is written into the base catalog (nested as i18next writes it; the
  file is made when the package has none).

## Formatting

The extension is `.bloom` files' default formatter, so Format Document (`Shift+Alt+F`) and, when you
turn on `editor.formatOnSave`, every save lay the file out as `bloom fmt` does (the language server runs
the same formatter, on the text in the editor). Whether to format on save stays your setting:

```json
"[bloom]": { "editor.formatOnSave": true }
```

A file that does not parse is left as it is (its diagnostics say why). **Bloom: Format Package
(bloom fmt)** saves the open files and runs `bloom fmt` over the whole package.

## The dev server

**Bloom: Start Dev Server (bloom dev web)** runs `bloom dev web` for the app (the active file's
package, else the workspace's app; it asks when there are several). The status bar shows it:
`▷ Bloom dev` when it is stopped (a click starts it), its address once it serves
(`localhost:8081`), and `⨂ 2 · localhost:8081` while a save does not compile. A click on it opens
its menu: open the page in the browser, open the live preview, show its output, run on a phone,
stop.

- The **compile problems** of the page (what keeps a save from reaching it) are in the Problems
  panel at their file and line, and go when the next save compiles.
- The **page's errors** the server forwards (uncaught exceptions, unhandled rejections,
  `console.error`) are in the Problems panel too, at the view their stack names (the stack names
  the served script's line, so the place is the view's declaration), and the whole stack is in
  the **Bloom Dev Server** output.
- **Bloom: Run on a Phone (BloomGO QR)** runs `bloom run go` in a terminal, which draws the QR code
  the BloomGO app scans (when the compiler has BloomGO).
- **Bloom: Open the App in the Browser** opens the page (starting the server first).

## Routes

The **Bloom Routes** view (in the Explorer) lists the app's routes with their addresses: the files of
`app/` (`/`, `/settings`, `/p/:id`, `/@:handle`, `/docs/*rest`…) or the cases of a hand-written
`Routable` enum, each with its case and values (`Route.p(id: String)`), the root marked with a house
and a redirect with where it sends. A click opens the route's file (its case's line, for a
hand-written enum). Its inline buttons open the route in the browser through the dev server, in the
live preview, or copy its address, asking for the values the address takes. The view follows the
files as they are saved, added and removed.

## Live preview

**Bloom: Open Preview** (the preview button in a `.bloom` editor's title) opens the app beside the
editor, drawn by the DOM runtime through the dev server (started when it is not running):

- **Devices**: a phone (390×844), a tablet (820×1180) or a desktop window (1280×800), scaled to fit.
- **Light, dark or auto**, and a **locale** of the package's catalogs (`Locale.prefer`).
- **Follow**: the preview shows the active file. A route's file shows its screen (one that takes
  no value; type an address with values in the address field), another file one of its views drawn
  by itself (the first that needs no value, a `struct …Preview: View` for one that needs some).
- **Hot reload**: a save is swapped into the preview in place, with its state kept.
- **Source and preview, both ways**: Alt+click a node (or turn on Inspect and click) to open the
  line that drew it; move the cursor in a `.bloom` file and what its line drew is outlined.
- The address field shows where the page is and goes where you type; Reload and Browser do what
  they say.

## The platform

The status bar's platform (`All`, `Web`, `Android`, `iOS`; **Bloom: Choose the Platform to Check
For**) is what the language server checks the files for: a platform's own files win (`Row.web.bloom`
on the web; `Row.android.bloom`, then `Row.native.bloom`, on Android), and only its `#if os(…)`
branches are read. `All` (the default, or the `bloom.platform` setting) checks each `#if os(…)` branch.
The choice is kept per workspace.

## Tests

The **Testing** view lists each package's tests (`test("name") { … }` in the `*.test.bloom` files
beside the code, or a `Package.bloom` package's `Tests/`), by file, and follows them as you type.
Run them all, a package's, a file's, or one (its ▷ in the gutter): the extension runs `bloom test`
in the package (with the one test's name as its filter), shows each test passed or failed with its
`#expect` message at its line, and the run's whole output (the check, Bun's report). A package that
does not check marks its tests errored.

## New files and bloom.json

- **Bloom: New Route** asks for an address as `app/` writes it (`settings`, `p/[id]`, `@[handle]`,
  `docs/[...rest]`, `search/[[query]]`, `(shop)/cart`) and makes its file with its screen
  (`PScreen` with `let id: String`, a catch-all's `[String]`, an Optional's `String?`).
- **Bloom: New Screen** makes `components/<module>/<Name>Screen.bloom` (a title and a scroll), for an app
  whose routes are a hand-written `Routable` enum or a screen pushed inside another.
- **Bloom: New Component** makes `components/<module>/<Name>.bloom`: a public view and a `…Preview` view
  with sample values, which the live preview draws.
- The same three are under **New Bloom File** on a folder of the Explorer (a folder of `app/` starts the
  address there; a folder of `components/` is the module), and New Route is on the Routes view.
- `bloom.json` is JSON with comments and trailing commas, validated (and completed) by the schema the
  extension carries, the compiler's `schema/bloom.schema.json`: it works offline, whatever the file's
  `$schema` says.

## Convert to Bloom

Select React code in a `.tsx` file (a component, or JSX alone) and run **Bloom: Convert to Bloom**
(also in the editor's context menu, and as a refactor on the selection; with nothing selected, the
whole file). The selection, with the file's imports, goes through the Bloom codemod
(`@oxy.so/bloom-language-codemod`: NativeWind `className` JSX and Bloom JSX to the language, where it
renders the same) and then `bloom migrate` (the language to `.bloom`, compiled before it is offered),
and the Bloom opens beside it: a `struct …: View` with its stacks, modifiers and tokens. What did not
convert is said at its top and in the Bloom output. The codemod is the workspace's install, else a
Bloom checkout's (`packages/bloom-language-codemod`, run by Bun), or `bloom.codemodPath`.

## Requirements

Install the Bloom compiler in your project:

```sh
npm install --save-dev @oxy.so/bloom-language-compiler
# or: bun add --dev @oxy.so/bloom-language-compiler
```

In a trusted workspace, the extension runs the compiler from the project's own `node_modules`, so
the editor always checks with the version the project builds with. Otherwise it runs `bloomc`,
then `bloom`, from your `PATH`. Highlighting and snippets work without the compiler.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `bloom.bloomcPath` | `bloomc` | The compiler to run as the language server, `bloom` or `bloomc`, by name or path. Left at the default, the workspace's own compiler is used first. The dev server, the tests and the other commands run the same compiler. |
| `bloom.dev.port` | unset | The port `bloom dev web` serves at; unset, 8081 or the next free one. |
| `bloom.platform` | `all` | The platform the language server checks for until one is chosen in the status bar. |
| `bloom.codemodPath` | unset | The codemod Convert to Bloom runs (`lib/cli.js` by Node, `src/cli.ts` by Bun). |

The extension also sets 2-space indentation for `.bloom` files, as the formatter writes them.

In an untrusted workspace, the extension never runs a binary from the workspace: only
`bloom.bloomcPath` or the compiler on your `PATH`.

## A taste

```swift
/// A title and a count, one more with each press.
struct Counter: View {
  let title: String
  @State private var count = 0

  var body: some View {
    VStack {
      Text("\(title): \(count)")
      Button(Text("Add one")).onPress { count += 1 }
    }
    .spacing("md")
  }
}
```

## Learn the language

- [Getting started](https://github.com/OxyHQ/Bloom/blob/main/docs/bloom-language-getting-started.mdx)
- [The tour](https://github.com/OxyHQ/Bloom/blob/main/docs/bloom-language-tour.mdx)
- [The language specification](https://github.com/OxyHQ/Bloom/blob/main/docs/bloom-lang-spec.mdx)
- [The toolchain: packages, modules and the `bloom` command](https://github.com/OxyHQ/Bloom/blob/main/docs/bloom-toolchain.mdx)

## Feedback

Report a problem or ask a question in
[the Bloom issues](https://github.com/OxyHQ/Bloom/issues).

## License

The Breathe License 1.0, a source-available license: see
[LICENSE](https://github.com/OxyHQ/Bloom/blob/main/packages/bloom-vscode/LICENSE).
