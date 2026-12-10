---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom dev web` serves a script of `public/` (`.js`, `.mjs`) as `text/javascript`, a `.txt` as `text/plain` and an `.xml` as
  `application/xml`: under `nosniff`, a browser refused to run a `public/` script it was sent as `application/octet-stream`
  (an app's own `sw.js`, a page the app frames).
