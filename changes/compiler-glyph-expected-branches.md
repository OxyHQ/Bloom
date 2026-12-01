---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `.name` of Bloom's icon set where an icon is expected now reaches a ternary's branches, a list's
  elements, a record literal's fields and a dictionary's values (`leadingIcon: c ? .close : .menu`,
  `NoteTipList(tips: [{ icon: .team, … }])`, `[String: Glyph]`); each was B0212. A TS prop typed
  `BloomIconComponent` (or an app's `IconComponent`) is read as a `Glyph`.
