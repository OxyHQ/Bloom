---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A playing `Video` keeps the screen on, on every platform: on Android the screen went off in the middle of a video, which never held
  it on. It holds the screen while it plays in front (`.keepAwake()`'s hold), and lets go when it pauses, ends or leaves.
