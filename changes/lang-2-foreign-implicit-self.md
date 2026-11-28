---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Implicit `self` works in an `extension` of a type declared in another file of the module (or another module). `cycle` reads `self.cycle` and `isTwelve()` calls `self.isTwelve()`, with the members of the type and of its other files' extensions. Before, only the members the extension's own file declared resolved.
