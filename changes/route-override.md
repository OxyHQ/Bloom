---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@route("/@:handle")` above a case of a `Routable` enum gives it an address of its own, in place of its name in kebab-case: segments of literals, `:label` values and a literal prefix with a value (`@:handle`), so `/@pepe` is `gemie(handle: "pepe")`. A value is text, a number, `Bool` or an enum with raw values; an Optional last value may be left off. The cases are tried by how fixed their first segment is (a literal one, then a prefix and a value, then a bare value; fewer values first, then as declared), so a static route wins over a dynamic one and `/@pepe` is never a static route. The checker holds the pattern to the case's labels (`B0106`). Kotlin (`Navigation.open`, `href`, the back stack, `gemies://@pepe` and `https://gemies.ai/@pepe` links: `Uri.getAuthority`, `href` keeps the `@`) and the DOM (the address bar, `pushState`, `popstate`, a reload, `%40` accepted, an enum parameter checked against its raw values); the React router (`--with-expo`, React Native) refuses it with a message. tree-sitter's grammar takes the attribute before a case, and `bloom fmt` prints it. Not on SwiftUI yet.
- The `/// path: /@[username]` doc-line convention of the web harness is replaced by `@route`.
