---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom.json` (ADR 0012): a package's manifest in JSONC with a published JSON Schema (`schema/bloom.schema.json`), holding only the app (`app`, with `platforms`) and its external `dependencies` and `bindings`. Its modules are its folders (`components/Feed` is `import Feed`, a source root's loose files the root's module), their dependencies their files' imports (a cycle is B0805 with the files), its routes `app/` (the `Route` enum in the module `Routes`, `RouteScreen` and `App` in the app, both under `.bloom/routes/`; a top `_layout.bloom` without `content` is the app's root view), its tests `*.test.bloom` beside the code, its fonts and pictures `assets/` and its catalogs `locales/<lang>.json` in i18next's form. `Package.bloom` keeps working; a package with both is B0817. `bloom new` writes the new layout.
- File routes take `[[name]]`, a last segment the address may leave off (`app/@[username]/[[tab]].bloom` is `/@:username/:tab`, one case with `tab: String?`).
- `bloom ir` and the Kotlin program read a target's own files: an app at the package's root no longer takes its nested modules' files too.
