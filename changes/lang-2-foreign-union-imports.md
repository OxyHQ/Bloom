---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `Foreign<"…">` alias of a TS discriminated union may now name types its file imports, whether TS types or Bloom ones.
  - It is read with those names, beside the declaring file, so a `switch` on its tag narrows it and its fields are typed in every file that imports it.
  - It was B0601.
- In the emitted TS, a `Foreign` alias whose text names its own file's imports is written by its name, wherever it is declared or imported, instead of having its text inlined. That text may name types only its own file imports.
- **CheckResult:** `foreign_aliases`.
