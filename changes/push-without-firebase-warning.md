---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- `bloom build android --release` and `--store` warn when the app uses `Notifications` but has no Firebase for its id
  (`app.googleServices` unnamed, missing, or without a client for the id): such a build never gets a push token, so no push
  reaches it (OxyHQ/Mention#2930).
