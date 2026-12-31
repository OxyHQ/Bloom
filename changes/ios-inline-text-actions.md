---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- On iOS, `Text(…).label(…).onPress { … }` stays a text run, so a paragraph built from both plain and labelled
  runs compiles. SwiftUI now preserves each child’s spoken label and restores the press handlers that were lost
  when combining runs, including children without a label. Tapping an interactive run invokes its local callback.
  An actionable paragraph keeps its intrinsic size when centered or truncated, including on the last line.
  An explicit `.onPress` or `.link` on the paragraph keeps precedence over child actions.
