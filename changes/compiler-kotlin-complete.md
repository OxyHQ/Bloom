---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The Kotlin backend covers the language's last four constructs, as Swift runs them:
  - a struct's `mutating func`, computed `set` and observed `var` (`willSet`/`didSet`) run as the checker's lowered functions (`Counter$bump(inout self, …)`, `Gauge$set$level`), the receiver's copy written back to its place; a class's observed field has a store of its own, so its `init` and its observers' own writes bypass the observers;
  - subscripts (`grid[r, c]`, `+=` through one, several told apart by their labels): a struct's on a copy written back, a class's in place;
  - `fallthrough`: the next arm's body runs after the arm's, its pattern untested;
  - associated types: `associatedtype Item` is the interface's type parameter, a conformer gives it (`Container<Long>`), and `C.Item` of a `C: Container` is the function's own type parameter.
- Property wrappers on Kotlin: the parser's tree is lowered as the checker lowers it (`backend::lower_wrappers`), so `_level` and the computed `level` are emitted.
- Kotlin collections: `[Int]()`/`Set<T>()`, a list literal where a `Set` goes, `Set`'s mutating members in place (`MutableSet`), a dictionary's and a set's sequence methods (`d.filter { $0.value > 1 }` gives a dictionary back), `{ k, v in }` over a dictionary's elements, `reduce(into:)`, `contains(where:)`/`allSatisfy`, and a `[K: V]` element write.
- `crates/native/scripts/jvm-programs.sh` runs the TypeScript tests' own programs (`test/packages/format-app/Sources/App/{Observers,PropertyWrappers,Mutating,Setters,Subscripts,AssociatedTypes,Collections,Dictionaries}.bloom`) on the JVM against those tests' values, plus a `fallthrough` program.
- The Kotlin backend leaves no golden with a kotlinc error (139 goldens, `compile-goldens.sh`) and reports no construct uncovered in them but the screen's chrome off the island target. On the island target the screen's chrome (`.title`, `.header`, `.toolbar`) is the host's, so it is ignored; elsewhere it is reported until the fully native host (ADR 0004). `ErrorBoundary` draws its content but cannot catch (Compose has none); docs/native-runtime-api.mdx has both.
- Kotlin keys a `[Double: V]` as Swift's `Double` does (`-0.0` is `0.0`, each `NaN` its own key), the runtime's `DoubleKeyMap`, as the TypeScript backend's `KeyedMap`; a `Double` in a string reads as the TypeScript backend writes it (`20`, not `20.0`).
- CI compiles every Kotlin golden with kotlinc and runs the JVM programs on the `android` job's default variant, with its Gradle, SDK and dependency cache (`.github/actions/android-native-check`); any kotlinc error fails it.
- Kotlin's `async let` is concurrent and structured: the rest of the block runs in a `coroutineScope`, each `async let` a child started at once and awaited where it is read; `await (a, b)` awaits them together.
- The standard library's Concurrency and HTTP on Kotlin: `ConcurrencyExterns.kt` (`TaskSignal`, `TaskHandle<T>`, `Pending<T>`, `Channel<T>`, `spawn`, `awaitAll`, an actor's serial dispatcher, reentrant at a suspension as Swift's) and `HttpExterns.kt` (over `HttpURLConnection`, from #1153), written into a project that compiles HTTP. `catch let e as HTTPError` tests the error with the type's `cast`.
