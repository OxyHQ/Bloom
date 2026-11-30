---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@jsClass` on a `final class` or an `actor` (in the `@jsOptions` and `@jsNull` interop
  family) emits a real JS class, so TS keeps a library's class API, as
  `new HttpService(config).refreshAccessToken(reason)`.
  - Its constructor runs `init` on the object `new` made, each field default once (an
    `@Observable` one's base first).
  - Its public methods and static members are on the prototype and the class, each calling
    the lowered function Bloom calls.
  - A public computed property is a getter, with a setter when it has one.
  - Its `.d.ts` is a `declare class` with its public stored properties only, each member's
    types spelled out.
  - Bloom's callers and the native backends are unchanged.
  - B0106 covers it on a struct, on a generic class, on a public method with two public
    forms, and on an `init?` (ADR 0004 G3).
