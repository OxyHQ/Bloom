---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `[String: V]` subscript on the TS backend reads the dictionary's own keys only (`$own`, an
  own-property check): `table["constructor"]`, `["__proto__"]` and `["toString"]` are `none`, as in
  Swift and on Kotlin, not `Object`'s members. A dictionary keyed by untrusted text (a stored
  colour, a route param, an API string) could read a function back.
- A key written in place (`table[k] = v`, `updateValue(_:forKey:)`) goes through `$put`, so
  `"__proto__"` is a key like any other instead of setting the object's prototype.
