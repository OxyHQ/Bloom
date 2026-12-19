---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`Composer($draft, { hasContent: true })`'
---

- `Composer`'s `hasContent` option: the draft holds content of the host's own beyond its text and files (a review's diff
  comments), so its action is send, enabled, even with nothing typed, not the microphone nor the app's empty action, as
  with files. On the web, Android and iOS, from the one `PortableComposer`.
