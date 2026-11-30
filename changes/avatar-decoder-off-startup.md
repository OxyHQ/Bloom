---
package: '@oxy.so/bloom'
bump: patch
section: Performance
---

- **The avatar payload decoder leaves the web startup.** `vector-loader` and `vector-compose`
  imported `VECTOR_ACTIONS` from `vector-pack`, which linked the whole decoder (about 1.8 KB
  minified, 1 KB gzip) into the first paint of every app that shows an avatar; only the lazy
  catalog modules decode. The constant now lives in `vector-actions` (`vector-pack` still exports
  it), and `vector-pack-lazy.test.ts` fails when anything but a catalog module links the decoder.
