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
| `bloom.bloomcPath` | `bloomc` | The compiler to run as the language server, `bloom` or `bloomc`, by name or path. Left at the default, the workspace's own compiler is used first. |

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
