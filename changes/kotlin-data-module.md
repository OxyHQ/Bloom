---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android the standard library's data module (Data.bloom) compiles into an app that reads a `@Query`, a `@PagedQuery` or makes a
  `Mutation`: its view hooks are Compose's (DataHooks.kt, one reader per call site, subscribed while composed) and its reads with no view
  (`observeKeyedQuery`, `QueryObservation`) and `QueryCache.configure` are the Kotlin runtime's, a `@Model`'s `Codable` coder writes its
  records to the device's copy, and `nextPage` gets the page params as on the web. The Kotlin emitter writes what the module needed: a
  generic `typealias`'s type parameters, a generic struct's `init` value type (`QuerySpec<T>`), a class member lowered from the checker
  (`callAsFunction`) without its class's type parameters again, methods told apart by their labels (`invalidate(exactly:)`), a
  constrained extension of a generic type (`extension Paged where T: PageOfItems`) as Kotlin extensions with its bounds, a `switch` over
  a value narrowed present, a hook calling a hook as `@Composable`, and the standard library's `toast` from BloomUI's package.
  compile-apps.sh's UIBench reads a keyed query, makes a `Mutation` and draws `QueryContent`, so kotlinc holds all of it.
