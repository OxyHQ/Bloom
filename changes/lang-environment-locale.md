---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@Environment(\.locale) private var locale` (SwiftUI's): the `Locale` the view is drawn in, the
  nearest `BloomProvider`'s or `LocaleProvider`'s `locale`, else the device's; `locale.identifier`
  is its BCP 47 tag (`es-ES`). The view draws again when it changes.
