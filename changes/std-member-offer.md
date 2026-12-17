---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- A standard library file reads a member of its own type whatever another library file's type names its members
  (`part.field` beside Time.bloom's internal `DateFormat.field`): the library's files are one module, whose `internal` names
  are exported for one another, as their offers already said. The sibling's member was offered by its name and refused as
  B0603 (`"./Time.bloom" has no pub item DateFormat$field`).
