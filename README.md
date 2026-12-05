# Bloom

**Bloom is a declarative programming language for apps.** You describe screens in `.bloom` files and
the Bloom compiler builds them as a native Android app (Jetpack Compose) and as a web app (the DOM,
with no React). **BloomUI** is Bloom's declarative UI framework: the views, modifiers and design
tokens those files use, plus the Bloom modules in [`packages/bloom-ui`](packages/bloom-ui).

Bloom is made by [Oxy](https://github.com/OxyHQ); [Gemies](https://gemies.ai) is built with it.

## What state it is in

- **Now: Android (Compose) and web (DOM).** `bloom build android` and `bloom build web` compile a
  standalone package. The compiler's test suite and the Gemies native app exercise both.
- **Later: iOS and OxyOS.** The compiler contains a SwiftUI backend and `bloom build ios`, but iOS is
  not the current target: the Swift work waits in archived branches until Android and web are done
  ([audit](docs/native-port-audit-2026-12.md)).
- **Known gaps** are written down, not hidden: [native gaps](docs/native-gaps-2026-12-04.md) and the
  open work by theme in [open pull requests](docs/open-prs-by-theme-2026-12.md).
- **This repository still contains the old React library.** The React Native kit published as
  `@oxy.so/bloom` (`src/`, `android/`, `ios/`) and the compiler's `react` target are a **legacy
  runtime**: the parity oracle the compiler is checked against, and the compatibility path for apps
  that still have a React host (Mention, Gemies RN). They are still built, tested and published; they
  are not where new work goes. They go when those apps leave the `react` target. See
  [the legacy runtime](docs/legacy-react-runtime.md) (the old README, install and provider setup
  included) and [the removal plan](docs/react-library-removal-plan-2026-12.md).

## Start an app

You need a Rust toolchain and [Bun](https://bun.sh). Install the command from this checkout:

```sh
cargo install --locked --path packages/bloom-language-compiler/crates/bloomc --bin bloom
bloom new MyApp
cd MyApp
bloom check              # the manifest and every module
bloom run web            # builds, then prints a loopback URL (PORT chooses the port)
bloom build web          # static files in .bloom/dist/web/
bloom build android      # a Compose app; --generate writes the project only, --release builds a release
bloom run android
bloom test               # the package's .tests targets
```

A package is `Package.bloom` (the manifest), `Sources/<Name>/App.bloom` and `Tests/`. Android builds need
the Android SDK 37, JDK 17 or later and Gradle 9.4.1
([details](docs/bloom-build-ios.mdx)). The whole command line, modules, bindings and
tests are in [the toolchain guide](docs/bloom-toolchain.mdx). A complete example package is
[`packages/bloom-language-compiler/examples/Demo`](packages/bloom-language-compiler/examples/Demo).

## The repository

| Path | What it is |
|---|---|
| [`packages/bloom-language-compiler`](packages/bloom-language-compiler) | the compiler and `bloom` command (Rust): checker, DOM backend, Kotlin/Compose backend and its runtime |
| [`packages/bloom-language`](packages/bloom-language) | the language's TypeScript runtime, the DOM renderer, tokens and generators |
| [`packages/bloom-ui`](packages/bloom-ui) | BloomUI as Bloom modules (`Package.bloom`) |
| [`packages/bloom-theme-engine`](packages/bloom-theme-engine) | the colour engine, written in Bloom |
| `packages/bloom-data`, `bloom-text`, `bloom-editor` | data stores, native rich text and the block editor |
| [`packages/bloom-language-codemod`](packages/bloom-language-codemod) | moves React/JSX code to `.bloom` where the result stays identical |
| `packages/bloom-vscode`, `bloom-tmlanguage`, `highlightjs-bloom`, `prism-bloom`, `tree-sitter-bloom` | editor and highlighter support for `.bloom` |
| [`docs/`](docs/index.mdx) | the language reference, the toolchain guide and the decision records ([`docs/adr`](docs/adr)) |
| `src/`, `android/`, `ios/`, `templates/` | the legacy React runtime (see above) |

## Words we use

A bar at the top or bottom of a screen is a **toolbar** (a top toolbar, a bottom toolbar), never a
header or a footer ([toolbar naming](docs/toolbar-naming.md)). **Bloom** is the language; **BloomUI**
is its UI framework.

## Working on Bloom

```sh
cd packages/bloom-language-compiler && cargo test --workspace   # the compiler; `bun run test` runs the full gate
cd packages/bloom-language && bun run test:unit                 # the language runtime
cd packages/bloom-language && bun run generate:dom --check      # generated DOM tables up to date
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md). Changes go in as
`changes/<topic>.md` fragments; only a release edits a `CHANGELOG.md` or a version.

## Documentation

[Docs index](docs/index.mdx) · [Toolchain](docs/bloom-toolchain.mdx) ·
[Language guide](docs/bloom-language-guide.mdx) · [Specification](docs/bloom-lang-spec.mdx) ·
[Standard library](docs/bloom-stdlib.mdx) · [Modifiers](docs/bloom-language-modifiers.mdx) ·
[Getting started](docs/bloom-language-getting-started.mdx) · [For agents](docs/bloom-language-for-agents.mdx)

## License

[The Breathe License 1.0](LICENSE), The Oxy Collective, Inc.
