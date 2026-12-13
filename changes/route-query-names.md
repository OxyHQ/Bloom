---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A route reads a query value under any name its address uses, a keyword of the language (`screen`, `type`, `default`) or no identifier
  (`redirect-uri`) included: `@query("screen") let startsAt: String?` on a file route's screen, and `@route("/login?screen=:startsAt")` (the
  names after a `?`, `name=:label` joined by `&`) on a hand-written `Routable` case. The DOM's navigator reads and writes the query under that
  name; `bloom check` names a query value that is no value of the case or is the path's, a name read twice, and a tab address with a query
  (ADR 0010).
