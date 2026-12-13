---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: a view's builder prop that takes parameters (`item: (Int) -> View`) handed to another view's slot hands its parameters on (`{ p0 in AnyView(item(p0)) }`): BloomUI Carousel's drum stopped Gemies' and every pull request's iOS build.
