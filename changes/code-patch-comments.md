---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'PatchView(selection:onSelectLines:annotated:annotation:), selectDiffLines(_:_:)'
---

- `PatchView` takes comments on its lines, as the kit's patch did: with `onSelectLines` each line's number is a button ("Comment on line
  12"), a second pick while a run is marked extends it, the run (`selection`) is drawn on the accent's fill, and `annotated` lines draw
  `annotation`'s view under them whatever the page. `selectDiffLines(patch, range)` reads a run back for the app's comment: its ends,
  its lines as a person names them and its excerpt, at most 200 lines (`DiffLinePoint`, `DiffLineRange`, `DiffSelection`).
