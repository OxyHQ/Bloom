---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android, `TextEditor` measures explicit rows with the current font, grows to its `autoResize` limit and scrolls longer drafts without discarding line breaks. Placeholders and disabled editing are supported.
