---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android builds Mention's settings: the standard library's `Appearance` (the person's light, dark or system scheme) is linked, `Loading().style(.inline | .top)` is drawn (in the line's flow, or a band twice the spinner's height), the network status no longer reads its stop function as `registerDefaultNetworkCallback`'s trailing lambda, and a closure that awaits where no `async` function is expected (`.onPress { await load() }`) runs as a task of the view's scope, as the web's promise starts by itself (a `let`'s closure stays an async function of its own).
