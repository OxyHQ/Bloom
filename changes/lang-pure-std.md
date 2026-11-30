---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- The standard library's view-free modules reach no React, React Native or Expo module, so a
  library that draws no view (`@oxy.so/core`) runs on plain Node. Those modules are Core, Math,
  Time, URL, JSON, HTTP, Concurrency, Regex, Logger and Localization's strings.
  - `runtime.ts` is pure.
  - The locale read a view re-draws on (`useLocalization()`) moves to `LocalizationHook.bloom`
    and `locale-hook.ts`.
  - The stores' native modules move to `stores.ts`, which only `Storage.bloom` imports.
  - A test follows the view-free modules' imports to the end.
- A declaration's name or an argument's label (`let href: String`, `(log: …)`) no longer
  imports another standard library file's function of that name. `URL.bloom` imported
  `Navigation`'s `href`, and with it the router. A struct field named `exp` imported Math's
  `exp`.
- A type's own member named as a standard library function (a field `exp`, an actor's `log`)
  is `self.exp` in its methods: the file no longer imports `Math.bloom` for it.
