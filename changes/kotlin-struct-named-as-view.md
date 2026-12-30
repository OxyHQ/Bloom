---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
---

- Android: a struct of one module named as a view of another (an app's `QualityRow` record beside BloomUI's internal
  `QualityRow` view) is built with its arguments by name. The view's props were taken for the struct's fields, so a call that
  skipped a defaulted field in the middle (`QualityRow(key:, label:, step:)` past `weight`) went by position and did not compile.
