---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `BottomBar(tabs)`: a bar handed its tabs as a list (`[Tab<String>]`), the one declaration of an app's destinations that its stack's
  `NavigationStack(tabs:)` takes on another shell (Mention: the web's bar and Android's stack). The DOM draws each tab by the glyph the
  build imports for its icon's name, and reads the list where it draws it: a badge or a picture that changes changes that tab alone,
  and the bar is not built again (`barTabs`).
