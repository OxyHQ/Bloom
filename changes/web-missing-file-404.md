---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- The web Worker answers a file the build does not have (its last segment has a dot: `/apple-touch-icon.png`, `/sw.js`) with a plain
  404 that nothing keeps when an image, a script or a fetch asks for it and no route of the app answers the address, as `bloom dev web`
  does: a script tag never gets the app's page, and a one-page app never answers it with a 200. A navigation to it still gets the app's
  not-found page with its 404, a route's dotted address (`/@ana@mastodon.social`) stays a page, and with a document origin the origin
  says what the address is.
