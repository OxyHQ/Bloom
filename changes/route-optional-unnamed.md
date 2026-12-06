---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `Routable` case whose last value is Optional and which an `@route` pattern does not name
  (`@route("/people/:username")` over `person(username: String, tab: String?)`) is in the Kotlin
  route table, its `tab` `none`: it was skipped, and no link opened it (Mention). A last value the
  pattern does name keeps both addresses.
