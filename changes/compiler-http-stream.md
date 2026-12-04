---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `HTTPClient.stream(…) { chunk in … }` and `.streamLines(…) { line in … }` read a response as it arrives
  (a model's answer, server-sent events) on Kotlin and the web: the closure runs while the request is
  open and the call returns when the body ends. A failing status is an `HTTPError` with its body,
  a cancellation closes the connection, and a character is never split between two chunks.
- `Task.signal` in a Kotlin `.task { }` compiles (the coroutine's cancellation is what stops the
  request) and `await Task.cancellation` waits for it.
- `scripts/jvm-programs.sh` runs one program with `PROGRAM=<name>`.
