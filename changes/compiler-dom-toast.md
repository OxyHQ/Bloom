---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A `.bloom` page that calls `toast(…)` builds for the DOM: it was an unresolvable import of the language's React entry, and is now the DOM runtime's own `$toast` (no React, no router). `toast.dismiss(id)` (or `toast.dismiss()`) is a member of `toast` on every target, and `action:` with `onAction:` is an option of every toast; Kotlin's runtime takes both (`toast.dismiss`, a text button on the card). See [toast on the web](../docs/web-toast.md).
