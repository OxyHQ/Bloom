---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A struct from another file or module can now be built without a field whose default is not a
  literal (`warningLabels: WarningLabels = WarningLabels()`, `[String]()`, `Date()`). Before, the
  field was demanded (B0206 "needs `warningLabels`"). On TS, the declaring file exports each such
  default as a function (`FeedPost$$default$warningLabels`). Construction elsewhere calls it, so the
  default is evaluated where it was written, with that file's private names. On Kotlin, the data
  class's own default applies.
