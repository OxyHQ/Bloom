---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- Set `app.supportsTablet` to `true` in `bloom.json` to build one iOS app for iPhone and iPad.
  The Xcode project and the XcodeGen spec declare all four interface orientations on iPad.
