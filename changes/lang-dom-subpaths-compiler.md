---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `--renderer dom` output imports its runtime from `@oxy.so/bloom-language/dom` and Bloom's glyphs
  from `@oxy.so/bloom-language/dom/glyphs`, not from a copy in the package's `.bloom/dom/`. The
  compiler embeds the same files, read from the language's source when it is built, and
  `bloom build web --renderer dom` bundles that copy, so a standalone build needs no install and
  draws with the runtime of the compiler that emitted it. An app that bundles the modules itself
  resolves the published package, pinned to the compiler's release.
