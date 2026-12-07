---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The Kotlin build compiles one file of a set of platform alternatives (`X.android.bloom`, else `X.native.bloom`, else `X.bloom`) and leaves `X.web.bloom` and `X.ios.bloom` out, as the checker reads them; both were compiled and declared their names twice. A route file's Kotlin file name is plain (`app/p/[id].bloom` is `app_p__id_.kt`).
