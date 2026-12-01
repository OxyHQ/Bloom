---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom migrate --write`: a written module that checks but still imports TS is migrated once more
  against the batch's `.bloom` modules, and the new text is kept when it checks and imports fewer TS
  modules. A pass that needs a neighbour's Bloom type (an icon handed as a `Glyph` to a row written
  in the same batch) no longer loses to the order the batch was written in.
