---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
existing: unchanged
---

- Internal: `bloom_lang`'s integration tests are one test binary instead of one per file (130), so a
  build directory holds about 130 fewer 115 MB executables and a pre-push links one of them.
