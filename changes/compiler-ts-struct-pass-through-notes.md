---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Documented
---

- The spec's interop rule says a passed-through TS value's value semantics assume TS does not
  change the object in place after handing it over, and the emit golden pins that a list read
  from it and written in place is copied first.
