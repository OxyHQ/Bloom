---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM draws `ErrorBoundary`: the content, or a fallback in its place when the content throws while it is drawn or when a part of it is drawn again (a branch, a binding, an effect). `context.retry()` draws the content anew (a remount, with a retry count), a changed `.resetKey` retries a failed boundary, `.onError` tells the app once per failure, `.fallback` is a view or a closure of the error, and the default fallback has a title, a message and a retry button (`.title`, `.message`, `.retryLabel`). A computation under a boundary reports its error to it (`root(…, catcher)` in the runtime).
