---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `await` of a TS call returning `void | Promise<void>` (read `Promise<Unit>?`) or `Promise<T> | undefined` is now accepted, as JS awaits either. The call is waited for and a rejection reaches the `catch`; before, B0215 said there was nothing to wait for, and dropping the `await` let a `defer` run before the promise settled. The result is `T?` (`Unit` for `void`). Such a type is emitted as TS's `Promise<void> | void`, so a TS `Load` callback still fits it. Repro from lang-mention-18 (Mention's UnpublishedSheet).
