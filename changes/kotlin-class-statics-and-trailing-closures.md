---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android a generic class's static function takes the class's type parameters (`fun <Input, Output> Mutation__make(…)`), and a
  class built with a trailing closure passes it by its `init` parameter's name (`Mutation(failure = …, perform = { … })`): both failed
  kotlinc, so the standard library's `Data` (every `@Query`, `Mutation` and `QueryContent`) did not compile in an Android app.
