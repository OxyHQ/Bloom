---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Module resolution checks whether an import names one of the module's own files against a set of its paths, canonicalizing each path at most once. Before, each import canonicalized both paths for every file of the module.
- Results on Mention's corpus, in a release build:
  - `bloom lsp` on PostItem: an edit's diagnostics take 48–59 ms (was 89 ms), and completion 72–79 ms (was 121 ms).
  - A cold `bloom check` of the 264 files takes 1.6–2.0 s (was 2.7 s), meeting the under-2 s target.
