---
package: '@oxy.so/bloom-language-codemod'
bump: minor
section: Added
---

- A style colour that is white, black or transparent, by name or hex, or white or black at a whole
  percent of opacity, is converted to that colour token: `backgroundColor: 'rgba(0, 0, 0, 0.4)'` is
  `.background('black/40')`. Any other colour written out, or a module constant that holds one
  inline, becomes a token of the file's app colour table, the way an icon's fill already did:
  `.background(appColors.color.LIVE)`.
- A StyleSheet that a file imports from an app module (`import { composeStyles as styles } from
  './ComposeScreen.styles'`) is read like the file's own. The CLI reads the module through the new
  `readModule` transform option, for relative and `@/` specifiers. Only styles whose values are
  written out are read, and the module keeps its declarations.
- A module-level number constant, or one that an app module exports, counts as its number: an icon's
  `width={SIZE}` becomes `.size(…)`, and an inline style's `height: ROW_HEIGHT` becomes `.frame(…)`.
  The parity corpus writes the number in the constant's place.
- A module-level `createTokenStyles((t) => ({ … }))` hook's styles are read where a component holds
  the hook's sheet (`const styles = useStyles()`, `styles.intro`). A colour token in the factory is
  its role, so `color: t.mutedForeground` becomes `.foreground('muted')`.
