---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: Android apps must place the same shared conversation controls in the same row as on the web'
---

- On Android a helper returning `View?` now gives its caller the view selected by a final `if` or `switch`. The control appears in its slot, and a missing control leaves no gap. In a conversation this keeps Attach beside the message field.
