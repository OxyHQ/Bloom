---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: `HTTP.putFileRange` and `HTTP.upload` report the bytes a finished upload sent. URLSession
  samples its progress, so a small body could be sent and answered with no progress callback, and
  the last count the app heard was 0.
