---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The TS-to-struct rule takes a field whose TS type Bloom cannot read. An index signature like `@oxy.so/contracts`' `UserNameResponse` (`[key: string]: unknown`) is one. The struct is read from it by its declared fields' names, TS checks each read, and an absent value stays absent. Before, it was B0201.
