---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The Kotlin backend, `bloom-native emit --target kotlin-compose` (crate `crates/native`, not in
  the npm package; ADR 0003): a checked `.bloom` package as Kotlin and Jetpack Compose, with no
  JavaScript, and the Gradle project around it. It reads the same checked program the
  TypeScript emitter does (`bloom_lang::backend`: the tree and the checker's tables by
  expression id). Structs are data classes with value-semantic writes
  (`posts[i].likes += 1` rebuilds the list), enums are enum classes or sealed interfaces,
  protocols are interfaces with their implementations as `override` members, extensions'
  members live in their type's class, generic functions keep their bounds, `@Observable`
  classes hold snapshot state per field, and actors run on a serial dispatcher. Golden tests per
  construct, over the TypeScript emitter's own 2.0 fixtures, record what is not covered yet;
  `crates/native/scripts/compile-goldens.sh` compiles every golden with kotlinc.
- `VirtualList`'s slots on Kotlin: `.headerContent(v)` and `.footerContent(v)` are the lazy
  list's first and last items, `.emptyState(v)` stands in for no rows, and
  `.onEndReached(action, threshold)` runs within `threshold` viewports of the end, once per
  length of the list (FlashList's `ListHeaderComponent`, `ListFooterComponent`,
  `ListEmptyComponent` and `onEndReached`). An island's screen header (a post, a profile) is the
  list's header slot.
- `.alignSelf(…)` on Kotlin: a child's own cross alignment in its stack; in a row `.stretch` makes
  it as tall as its siblings make the row (React Native's `alignSelf: 'stretch'`), so a thread's
  line runs down the avatar's column to the row's bottom. The runtime has the thread glyphs
  `cornerDownRight`, `global` and `lock`.
- A view's call that skips a defaulted prop passes the props after it by name on Kotlin
  (`FeedRow(post:, onIntent:)` past `thread`), where it passed them by position.
- `VirtualList(people) { person in … }` and `VirtualList(people.enumerated()) { i, person in … }`
  on Kotlin: Swift's trailing row is handed the runtime's row, its item (and index) bound to the
  closure's names.
- The Kotlin runtime's images decode to cover their view and no larger (`inSampleSize`, then the
  decoder's own scaling), into a memory cache of at most 24 MB (it was up to 96 MB, beside React
  Native's own caches) that gives way on `onTrimMemory`.
- The Kotlin runtime's video buffers ten seconds ahead and plays from one, as an app's React
  Native players are set to (Media3's default is fifty seconds, held in the Java heap).
- Main's core17 to core18e on Kotlin: Swift's condition lists and `if case`/`guard case`/`while
  case` (one nested `if` per clause, each clause's bindings in scope for the next), `repeat …
  while`, `for case let` and `for … where`, nested functions, a class's `willSet`/`didSet` and
  computed `set`, operator functions (`T__add`, `T__neg`, `+=` through an `inout`), `Comparable`
  (a type's `<`, a tuple's lexicographic order, `sorted()`/`min()`/`max()` through it), free
  functions overloaded by their labels, statics read and written from a static member and
  through `Self`, `case let k where …`, range patterns, and a guarded catch-all. A struct's
  observers and computed `set`, subscripts, `fallthrough` and `associatedtype` are reported as
  uncovered.
- The standard library on Kotlin: `Character`'s properties (`isOne`) and `localize`'s
  `defaultValue`.
- The Kotlin runtime's images are cut at their box: a `cover` image drew past it (a Profile
  banner over the summary under it).
- `.surfaceFill` on Kotlin: the fill of the surface a view sits on, which an island's host hands
  it, else the page's background (generated with the theme).
