# Bloom

**Bloom is a declarative programming language for apps.** You describe screens in `.bloom` files and
the Bloom compiler builds them as a native Android app (Jetpack Compose) and as a web app (the DOM,
with no React). **BloomUI** is Bloom's declarative UI framework: the views, modifiers and design
tokens those files use, plus the shared Bloom components in [`ui/`](ui).

Bloom is made by [Oxy](https://github.com/OxyHQ); [Gemies](https://gemies.ai) is built with it.

## What state it is in

- **Now: Android (Compose) and web (DOM).** `bloom build android` and `bloom build web` compile a
  package. The compiler's test suite and the Gemies app exercise both.
- **Later: iOS and OxyOS.** The compiler contains a SwiftUI backend and `bloom build ios`, but iOS is
  not the current target ([audit](docs/native-port-audit-2026-12.md)).
- **Known gaps** are written down: [native gaps](docs/native-gaps-2026-12-04.md).

## Start an app

You need a Rust toolchain and [Bun](https://bun.sh). Install the command from this checkout:

```sh
cargo install --locked --path compiler/crates/bloomc --bin bloom
bloom new MyApp
cd MyApp
bloom check              # the manifest and every module
bloom run web            # builds, then prints a loopback URL (PORT chooses the port)
bloom build web          # static files in .bloom/dist/web/
bloom build android      # a Compose app; --generate writes the project only, --release builds a release
bloom run android
bloom test               # the package's tests
```

The whole command line, modules, bindings and tests are in [the toolchain guide](docs/bloom-toolchain.mdx).
A complete example package is [`examples/Demo`](examples/Demo).

## The repository

| Path | What it is |
|---|---|
| [`compiler/`](compiler) | the compiler and the `bloom` command (Rust): checker, DOM backend, Kotlin/Compose and SwiftUI backends |
| [`runtime/`](runtime) | the platform runtimes the compiler emits against: `web/` (the DOM renderer, TypeScript), `android/` (Compose), `ios/` (SwiftUI), and their `assets/` |
| [`stdlib/`](stdlib) | the standard library |
| [`ui/`](ui) | BloomUI's shared components, in Bloom |
| [`examples/`](examples) | example packages |
| [`tools/`](tools) | the codemod, the VS Code extension and the grammars for editors and highlighters |
| [`docs/`](docs/index.mdx) | the language reference, the toolchain guide and the decision records ([`docs/adr`](docs/adr)) |

## Working on Bloom

```sh
cargo test --workspace                          # the compiler
cd runtime/web && bun run test                  # the web runtime
cd runtime/web && bun run generate:dom --check  # its generated tables are up to date
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md). Changes go in as
`changes/<topic>.md` fragments; only a release edits a `CHANGELOG.md` or a version.

## Words we use

A bar at the top or bottom of a screen is a **toolbar** (a top toolbar, a bottom toolbar), never a
header or a footer ([toolbar naming](docs/toolbar-naming.md)). **Bloom** is the language; **BloomUI**
is its UI framework.

## License

[The Breathe License 1.0](LICENSE), The Oxy Collective, Inc.
