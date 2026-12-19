---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'import Code: PatchView(patch:wrap:), patchLines(_:)'
---

- BloomUI's Code draws one file's unified patch: `PatchView(patch:, wrap:)`, the kit's patch lines ported from Gemies: each line's
  number in a column as wide as the largest, its sign and its code in the monospaced face at 12 on 18, added lines on the success
  subtle fill and removed ones on the error subtle fill, hunk headers and notes on the muted fill, 400 lines at a time with "Show N
  more lines", wrapped or scrolling sideways; `patchLines(_:)` reads a patch into its numbered lines. One `.bloom` source for the web,
  Android and iOS.
