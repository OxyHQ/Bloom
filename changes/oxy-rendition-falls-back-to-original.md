---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A size of an Oxy picture (`https://cloud.oxy.so/<id>?variant=w640`) that does not load is loaded as the picture itself (the same
  address without `variant`), on the web (one listener for every `<img>` the runtime draws) and on Android (`ImagePipeline`): an
  image whose sizes answered 404 drew nothing while its original loaded.
