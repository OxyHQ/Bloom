---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- The shared development server for an app with a locked Bun toolchain follows its own checkout. Source compiler builds and retries for other apps leave it running.
