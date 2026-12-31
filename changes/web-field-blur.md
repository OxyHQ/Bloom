---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: keep keyboard edits and suggested drafts in sync in the shared Bloom editor'
---

- A web text field shows a new draft after the Android keyboard closes without
  ending composition. Choosing a suggestion also fills an empty composer while
  the keyboard stays open. Other updates leave marked text to the input method.
