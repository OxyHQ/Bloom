---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Bloom IR lowers view bodies from the native backends' tree (`backend::native_tree`, through
  `CheckResult::ui_forms`), so a patched body draws what the AOT body draws (a `List` is a
  `List`). P042 is retired: a changed view body now patches, flagged `row` when it is a list's row.
