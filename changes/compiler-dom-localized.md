---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws translated text: `Text("key")` and `String(localized:)` (with `args:`,
  `count:` and `defaultValue:`) in a view, its members and its functions. Before, a view that
  showed one was B0961, since its locale was read with a hook. Built for the DOM, the view
  observes the preferred locale (the standard library's new `observeLocale`, under the runtime's
  `$observe`), so `Locale.prefer` draws only the localized texts again.
- `@Environment(\.locale)` on the DOM (was B0960): the runtime's built-in value, the device's
  locale where nothing sets it, as on the React path with no `BloomProvider` locale.
- `bloom build web --renderer dom` registers the package's catalogs (`Resources/Localizable/`) in
  its entry, as the React entry does.
