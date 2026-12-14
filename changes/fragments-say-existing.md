---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Documented
existing: unchanged
---

- Every changelog fragment says whether what apps already see changes (`existing: unchanged | changed`), and a change to
  `runtime/`, `ui/` or `stdlib/` that changes it names the `opt-in:` apps use to get the new behaviour or, global by design,
  who `approved:` it and why (`changelog:check`, changes/README.md): new behaviour lands beside the old.
