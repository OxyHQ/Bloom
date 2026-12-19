---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- `imageSource(bytes:mimeType:)` and `imageSource(base64:mimeType:)` compile on Android: they are a module of their own
  (`ImageSource.bloom`, Bloom through and through) that an app calling them links with `SecureRandom`'s `base64Encoded`, where they
  sat in `Image.bloom`, which no native build compiles (kotlinc: unresolved reference `imageSource`). `BlurHash` and `HTML`, which call
  `base64Encoded` since it became the library's one encoder, link `SecureRandom` too. A native build links the standard library's
  module of an overloaded function an app calls (`imageSource$0$bytes$mimeType`), which it took for the checker's own sugar.
