---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `ListItem(title)` as Bloom's React Native list row on a phone: `.prefix()`
  in a 36 box, the title (`body-medium`, one line) over `.supporting()` (`body-2-regular`, the
  secondary text, `.supportingLines()`, where `.adaptive` clamps at 3 as React Native does), or the caller's `.content()`, then `.trailing()`, kept when
  it draws nothing so its gap stays; 10 apart, 10 across and 8 down, at least 56 tall
  (`.density("compact")`: 8 apart, 6 across, 30 tall). The row is 28 round; its own `.onPress`
  tints it with the selected fill while pressed, as `.active()` does; `.disabled()` dims it to half
  and takes no press; `.label()` names it. `.link`, `.footnote`, `.attachments`, `.onPrefetch`, the
  selection modifiers, `.rowActions`, `.swipeActions`, `.swipeEnabled` and `.contextMenu` are
  reported as not drawn yet.
