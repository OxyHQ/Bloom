---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The Kotlin backend follows the compiler's latest language:
  - `#if os(…)` and `#if DEBUG` are read for Android (the build's `Options.platform`), the parser's tree the backend emits included, so `#if os(Android)` keeps its branch;
  - Swift's spellings of the built-ins (`components(separatedBy:)`, `replacingOccurrences(of:with:)`, `hasPrefix`, `first(where:)`, `firstIndex(of:)`, `element(at:)`) are the runtime's members;
  - `Double.nan`, `Double.infinity`, `isNaN`, `isFinite`, `isInfinite`, `Int(exactly:)` and `await Task.yield()`;
  - `rounded()`, `floor()`, `ceil()` and `truncated()` give a `Double`, and a string's slices (`s[a..<b]`, `s[a...]`, `s[..<b]`) are in characters, as on TypeScript;
  - `@Environment(\.locale)`, the app's preferred locale as the standard library's `Locale`;
  - generic views (`struct TitledList<T: Titled>: View`), a view's own view function drawn with a modifier, `VirtualList(people, renderRow)`, and `extension ClosedRange`/`extension Range`.
- The JVM programs run core19's `ActorReentrancy.bloom` with the standard library's Concurrency: actors are serialised and re-entrant at `await` on Kotlin, with the TypeScript test's traces.
