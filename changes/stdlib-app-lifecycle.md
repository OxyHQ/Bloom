---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `AppLifecycle`: `isForeground`, `onForeground(_:)` and `onChange(_:)`, from the page's visibility on the web and the started activities on Android (no lifecycle library), for work that catches up when the app comes back (a token refresh). iOS is not written yet.
