---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Bloom's share on Kotlin: `shareUrl(ShareUrlInput(url, title, message))` and the composable
  `useShare()` (Bloom's `shareUrl` and `useShare`) send a link through Android's chooser, as
  React Native's `Share.share` does: `ACTION_SEND` of plain text, the link after any message, the
  title as the subject. Where no chooser can start, the link goes to the clipboard (`Copied`); the
  outcome is Bloom's `ShareOutcome`. A native host passes it to a screen's `onShare`.
