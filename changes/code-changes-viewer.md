---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'import Code: ChangesViewer(changes:header:onCopyPath:), ChangedFileSection, ChangesFileTree, DiffStat, PatchView(layout: .split)'
---

- BloomUI's Code draws the files an agent changed, ported from the kit's changes viewer: `ChangesViewer(changes:)` with a toolbar
  (Unified or Split, Wrap lines, Collapse all / Expand all), a tree of the files when there is more than one (`ChangesFileTree`,
  `fileTreeRows`), and a folding section per file (`ChangedFileSection`: its `A`/`M`/`D`/`R` mark, path, `DiffStat`, copy and chevron,
  its patch while open or why there is none), the first 600 changed lines open; `PatchView(layout: .split)` lays the old and new files
  side by side (`patchSplitRows`). `ChangedFile` is the app's file and patch.
