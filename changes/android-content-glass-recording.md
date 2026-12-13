---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a glass in a screen's content records its content again when the platform dropped the recording (a fullscreen, a rotation,
  a trim of the window's resources), as a toolbar's glass does. It drew its glass with nothing on it: Watch's action row was empty pills.
