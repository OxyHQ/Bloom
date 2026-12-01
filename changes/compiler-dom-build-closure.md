---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom build web --renderer dom` checks only the page's own modules: the view `--view` names
  and every module it reaches. It no longer checks the whole package first without TS imports,
  so a module still in migration mode elsewhere in the package does not fail a page that never
  reaches it. The page's warnings are reported as before.
