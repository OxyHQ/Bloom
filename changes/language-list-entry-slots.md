---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A `List`'s and a `SectionedList`'s entries take language nodes in their slots (`leading: AvatarGroup(faces)`, `trailing: Badge(role)`, the `ListRow` type), drawn in the list's own tree: a row costs what the JSX in its slots does (the cost gate holds Allo's share and members rows to it). A language root in a slot (`toElement(chain)`) is drawn as part of the tree too, where it was a boundary per row.
