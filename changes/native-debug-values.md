---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android and iOS debug builds now select `#if DEBUG` and the debug
  constants in `BuildConfig`, including when generating a project for IDE use.
  Regenerate with `--release` before assembling a release by hand.
