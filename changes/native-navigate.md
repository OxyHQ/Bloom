---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `navigate("/t/[name]", name: term)` on the Kotlin native host. It is the runtime's action that
  opens the route at that path over the screen in front:
  - each `[param]` is filled from the labelled values, and `[...rest]` takes several segments;
  - a `(group)` segment is left out.

  A path that names no route opens nothing, and in a development build the log says so.
- On Kotlin, `--std Navigation` no longer emits the standard library's Navigation bridge, whose
  `./routing` externs Kotlin never had. The runtime's `NavigationStack` is the implementation.
