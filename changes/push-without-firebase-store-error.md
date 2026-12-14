---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom build android --store` fails when the app uses `Notifications` but has no Firebase client for its id: a store release
  that never gets a push token reached people once with no push at all (OxyHQ/Mention#2930). `--release` still warns, and a
  development build (`<id>.dev`), which may have no client, says nothing: debug builds without push are normal.
