---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: `Deferred`'s modifiers (`.frame`, `.padding` and every universal one) go on a box around what it draws, as the DOM's wrapper
  carries them; they were reported, and Oxy's sign-in panel kept every app that reads it from compiling for Android.
