---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `Avatar(source, options)`, Bloom's `Avatar` without React: the photo in its
  shape (a circle as react-native-web's image, any other shape clipped by its outline), the theme's
  tertiary fill until it arrives; on failure its `fallbackSource`, then the initials on the tint's
  disc or the app's `placeholderColor`, else Bloom's default picture; a transient failure asked for
  again 2 s and 8 s later. `.size` (a rung or points), `.tint`, `.shape`, `.label` and
  `.cornerRadius`. Its stylesheet is kept only on a page that draws one.
- The DOM runtime's `defineTokens`: an app's tokens as the values its modifiers read (a size in
  points, a leading as its ratio, a colour as written, and `.opacity(…)` that colour at an opacity
  as the React path paints it).
- `Avatar`'s options take `placeholderColor`, the app's colour behind the initials or the default
  picture (Bloom's `Avatar` prop), on the React path too.
