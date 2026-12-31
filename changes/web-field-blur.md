---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: keep keyboard edits and suggested drafts in sync in the shared Bloom editor'
---

- A web text field shows a new draft after the Android keyboard closes without
  ending composition. While the keyboard is composing, the field still leaves
  the marked text and caret to the input method.
