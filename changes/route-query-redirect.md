---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A label the `@route` path does not name is the address's query (`@route("/feeds/view")` over `case feedView(descriptor: String)` is `/feeds/view?descriptor=trending`): `B0106` no longer asks for every label in the path. An Optional one may be left off; any other is required, so an address without it names no case. The DOM reads and writes the query; a Kotlin table is given a link's path alone, so it opens such a case only when its query values are all Optional (`null`), and `href` is the path.
- `@redirect("/")` above a case of a `Routable` enum makes it an address and not a screen of its own: once its screen has appeared the DOM's navigator replaces its entry with the route the path names (expo-router's `Redirect`), and a page opened at it starts with that entry alone, so no tape is seeded in the browser and no entry of the redirecting case is left in the history. The case has no values (`B0106`). The route table carries `redirects`; `bloom fmt` prints it; the React router refuses it with a message; Android has no address bar and draws the case's own screen.
