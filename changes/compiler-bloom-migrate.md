---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom migrate [--write] [--report] [--print] [--jobs N] <paths…>`: moves embedded-language
  `.tsx` modules to Bloom 2.0 `.bloom` files (ADR 0002, phase D). It covers views, screens and
  routes, a file's TS imports kept in migration mode, className through the codemod's table, and
  `toElement`/`Embed` from the language's core entry. A file is written only when its migration
  checks. `--report` lists what stays TS and why. This is the `bloom_migrate` crate.
