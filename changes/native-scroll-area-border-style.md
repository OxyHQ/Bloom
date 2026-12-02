---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `ScrollArea` takes `.spacing()` and `.contentMargins(edge, space)`, and lays its content
  out as React Native's content container does: a column, or a row when `.axis(.horizontal)`.
  Before, its children were stacked on top of each other in a box. `.scrollbar(.never)` is accepted,
  since Compose draws no scroll indicator. Showing one (`scroll`, `hover`, `always`) is reported as
  not supported yet.
- Kotlin: `.borderStyle(.dashed)` and `.borderStyle(.dotted)` draw the view's `.border` as dashes
  three widths long or dots one width long, as React Native draws them on Android. This works on
  every edge or on one, with the border's corners. Before, it was emitted as an unresolved
  modifier.
