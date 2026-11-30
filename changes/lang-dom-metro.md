---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Metro adapter's per-module renderer (ADR 0004's migration):
  `withBloomLanguage(config, { dom: ['path/to/Screen.bloom'] })` draws the listed files on the DOM
  in the web bundle. Android and iOS draw them through React as before.
  - Each file still exports its views as React components, mounted through
    `@oxy.so/bloom-language/dom/react`, so its TS importers do not change. Each view's DOM function
    is exported as `View$dom`.
  - A view called from another `.bloom` module is that module's DOM function (`$dom(View)`), and
    a module built for React is an error naming it.
  - The transform fails unless the app resolves the `@oxy.so/bloom-language` release the compiler
    emits for (`languageVersion()`, the pin `bloom new` writes).
  - The DOM files are part of the transform's cache key. Without any, the key is unchanged.
- `reactExports` (compile option, with `renderer: "dom"`) is what the adapter compiles them with.
