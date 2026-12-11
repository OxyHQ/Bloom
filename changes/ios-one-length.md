---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- One length on every platform (the spec's `lengths`, ADR 0016): a token, a percentage of the parent or points. On iOS it is
  `Tokens.Length` (a string or float literal makes one; `Tokens.Space`, `Padding`, `Margin`… are its aliases), so a `Space` an app
  declares holds `"55%"` as on Android and the web, and a frame reads it as that share of the parent (in a stack, of the stack's room).
- Mention compiles and launches on iOS: the Swift backend reorders a view's arguments where a value goes, marks a function's function
  parameters `@escaping`, defaults a view's optional children (any subset may be given), erases a view function's early returns, wraps
  an awaiting press in a task, keys `.task(id:)` by a tuple (`BloomKey`), renames a method that shares a stored member's name, draws a
  slot's chosen view as its builder, erases a long run of sheets, and reads a text's characters, `compare`, a variadic's element and
  the standard library's `Duration` as Bloom does. BloomUI gains `Accordion`, `Popover`, the media views (`SnapshotView`, `Placed`,
  `Filtered`), `FileDrop`, ActionBar's look (`size`, `axis`, `tint`, `showZeroCounts`), per-side corners, numeric flex and tracking,
  `Loading.style`, TextField's prefix, suffix, caret and key commands, and the standard library's `MediaRender` types.
