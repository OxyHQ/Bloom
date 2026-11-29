---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Twenty-nine common errors gain a `help` line that says how to fix them:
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
  - an enum case's payload count.
- A gate (`tests/diagnostics.rs`) counts the diagnostics built without one, and a new diagnostic must come with its help line.
