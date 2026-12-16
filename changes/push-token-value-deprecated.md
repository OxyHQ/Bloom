---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Deprecated
existing: unchanged
---

- `PushToken.value`, the token as one string (on the web the subscription's JSON): read `PushToken.address`. It keeps working;
  a read of it warns (B0951).
