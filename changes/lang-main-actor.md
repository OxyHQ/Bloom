---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@MainActor` (Swift's global actor) on a `final class` or a `func`: its state and work stay on
  the main thread (oxy-core-bloom-2's G9, for `@oxy.so/core`'s HttpService).
  - Main-isolated code calls the class's members and reads its `var`s in place. That code is the
    class's own members, a `@MainActor` function, a view's body, members and handlers, and any
    synchronous closure or task started in one. A `Task.run` there inherits the actor.
  - An async closure written there is not isolated, because an actor may run it on its own
    thread. It reaches the class with `await`.
  - These rules cover instance members. A class's `static` members aren't checked yet.
  - Elsewhere a member call or a `var` read takes `await`, which hops to the main actor. An
    `async let`'s value counts as awaited, since its child task awaits it. In a synchronous
    function off it, it is B0404. A `let` is read anywhere.
  - On an `actor`, a struct or an enum it is B0106.
  - TS: the class is emitted byte for byte as without it, so a `@jsClass` one keeps a synchronous
    TS API. A hop is an `await`.
  - Kotlin: the work runs on the runtime's `BloomMain.dispatcher` (`Dispatchers.Main.immediate`,
    which a JVM program sets itself), through `mainIsolated` and `spawnMain` (`MainActor.kt`).
- Kotlin: an actor's or a `@MainActor` class's method may `return` after an `async let`. That
  form was refused as "a `return` after an `async let` in a nested block".
