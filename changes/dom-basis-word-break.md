---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The web draws `.basis(length)` and `.wordBreak(…)` (they were B0960). `.basis` is the view's `flex-basis` (a space rung, a share of the parent, `fit` or points), its length along its stack's axis before the room left is shared; Android sets it as the view's width in a row and its height in a column (a weight after it still shares the room left), nothing outside a stack (it wrote a `bloomBasis` the runtime did not have). `.wordBreak(.all)` lets a text's line break between any two letters (`word-break: break-all`: a hash, a key), `.wordBreak(.words)` only inside a word too long for its line (`overflow-wrap: break-word`); Android's `Text` takes it too (it was passed a parameter the runtime did not have): `.all` fills each line before it breaks (Compose's greedy `LineBreak.Simple`), `.words` is the platform's own breaking. iOS draws neither yet.
