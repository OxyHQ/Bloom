---
package: '@oxy.so/bloom-language-compiler'
bump: major
section: Breaking
---

- New Bloom web apps use the DOM renderer for `bloom build web` and `bloom run web`. Both commands use the package's .bloom entry point and build without installing React Native, Metro or Expo. Apps that declare an Expo host retain their existing build, and library builds can choose their renderer explicitly.
