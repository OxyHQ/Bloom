---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Compatibility
---

- `bloom build android --with-expo` (and iOS's Expo build) takes `App(id:)` as the package and
  bundle id, as `bloom build android` does. It used `so.bloom.<name>`, so an app with an id had
  two builds that were two different apps. An app that declares `App(id:)` and already shipped a
  `--with-expo` build under `so.bloom.<name>` changes id with this release: remove `App(id:)`, or
  set it to `so.bloom.<name>`, to keep updating the app it shipped.
