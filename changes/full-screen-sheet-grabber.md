---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On the web a full-screen sheet (`.sizing(.fullScreen)`) and a sheet with `.dragIndicator(.hidden)` draw no grabber and reserve no strip for
  it again: the rule that draws a sheet toolbar holding the grabber though it is empty outranked `[hidden]`, and Mention's stories viewer and
  Gemies' camera showed a bottom sheet's handle at their top. The hidden sheet toolbar now gives the grabber back, and its rule comes last.
