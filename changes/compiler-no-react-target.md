---
package: '@oxy.so/bloom-language-compiler'
bump: major
section: Breaking
---

- The `react` target is gone: the web is the DOM renderer, Android and iOS the standalone application. `--renderer react`, `--target react-native`, `--with-expo`, `bloom init --adopt`, the Metro adapter (`./metro`, `./metro-transformer`) and the manifest's `adopt:`, `stopgaps:` and `reactNativeFromSource:` are removed; a TS component or hook in a view is B0961 in a web build. `--renderer dom` and `--target native` are still accepted. The package lives in `compiler/` of the repository.
