---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `JSONValue`'s lenient reads (`.string`, `.number`, `.int`, `.bool`, `.array`, `.object`) in a file checked outside a package (`bloom migrate`'s drafts) are the TS value's fields again, not B0205 "`JSONValue` has no member": the standard library's extension is not in scope there. Any other member is still B0205.
