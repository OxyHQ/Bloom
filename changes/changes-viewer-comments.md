---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '`ChangesViewer(selection:onSelectLines:annotated:annotation:)`'
---

- `ChangesViewer` takes `PatchView`'s line comments for every file: `selection: ChangedLines?`, `onSelectLines: { lines in … }`,
  `annotated: [ChangedLinePoint]` and `annotation: { at in … }`, each naming its file's path. `ChangedFileSection` takes `PatchView`'s
  own (`selection`, `onSelectLines`, `annotated`, `annotation`). A file with an annotated line starts open.
