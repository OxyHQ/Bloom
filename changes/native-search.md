---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `Search($query)` as Bloom's React Native `Search` draws its field on
  Android: the `TextField` shell as a pill, 44 tall under a finger, the magnifying glass first, and
  the ✕ while the query has text, which calls `.onClearText` and keeps the focus. `.label()` is its
  name and placeholder ("Search" by default) unless `.placeholder()` says otherwise; the return key
  is the search key (`.submitLabel()` changes it) and runs `.onSubmit`, then leaves the field; no
  autocorrect or capitals unless asked; a press that focuses it selects its text. `.autoFocus()`,
  `.focused()`, `.maxLength()`, `.keyboard()`, `.inputMode()`, `.disabled()` and `.editable()` are
  `TextField`'s. A collapsible search (`.collapsible`, `.presented`, `.trigger`), `.tokens` and
  `.trailing` are reported as not drawn yet.
