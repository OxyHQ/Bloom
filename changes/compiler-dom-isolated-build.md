---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- `bloom build web --renderer dom` builds an app in an empty directory: `@oxy.so/bloom-language/text` is the
  compiler's own copy (no `node_modules`, no symlink), `KeyValueStore` and the other stores keep their
  values in `localStorage` (the native modules' TurboModule specs are `null` on the web, and a `.web.ts`
  file is taken where there is one), a reached `X.bloom` is built from its `X.web.bloom` alternative, and
  the `Resources/Localizable` catalogs are registered.
