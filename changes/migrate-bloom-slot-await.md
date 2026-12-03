---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloomc migrate`: an async closure handed to a `.bloom` module's function (`EmptyState({ error:
  { onRetry: async () => { await onRetry() } } })`) is Bloom's, its slot typed `async throws`, so its
  `await` is `try await`. It was written in the TS-callback form, `await x?`, which is B0214 there.
