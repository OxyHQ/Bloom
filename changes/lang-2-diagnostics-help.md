---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Sixty-eight errors gain a `help` line that says how to fix them:
  - argument counts, an extra argument, missing TS arguments;
  - a parameter or field given twice;
  - `+=` of a non-number;
  - indexing what has no subscript;
  - an operator a type lacks;
  - branches of two types;
  - `for … in` over a non-sequence;
  - the built-in calls' argument shapes (`Regex`, `Array(…)`, `import(…)`, `EnvironmentKey`, `catching`, `Binding`);
  - a trailing closure nothing takes;
  - struct arguments by name and spread order;
  - an enum case's payload count;
  - type arguments, key paths, `Partial`, raw values, imports of names a module lacks, misplaced `fallthrough`, unassignable places, unknown fields, members, methods and subscripts, tuple indices, builder parameters, a component's missing props, conformance and constraint failures, and a module imported twice.
- A gate (`tests/diagnostics.rs`) counts the diagnostics built without one (now 59 of 399), and a new diagnostic must come with its help line.
