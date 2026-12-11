---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A web build's page loads itself again once when its entry or a chunk of it fails to load before anything is drawn (an entry a
  cache kept asking for a chunk of a release the server no longer has: an old service worker's, a tab open across a release),
  and says "The app could not start" only when it fails again at that address. A picture, a font or a stylesheet that fails to
  load no longer counts as the app failing (it wrote the line over a page that then drew), nor does a script's error once the
  app has drawn; the catalog the head asks for no longer counts as an unhandled rejection when it fails (the app draws without it).
