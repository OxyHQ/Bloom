---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A generic TS type given its arguments keeps them: `var textInputRef: Ref<MentionTextInputHandle>?`
  (React's `Ref`) is `Ref<MentionTextInputHandle>` in the view's `.d.bloom.ts` and its TypeScript,
  where it was the bare `Ref`, so a TSX caller's `textInputRef={(el) => …}` had an implicit-any
  parameter (TS7006). The declarations import what the arguments name.
