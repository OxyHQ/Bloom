---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom migrate [--write] [--report] [--print] [--jobs N] <paths…>`: moves embedded-language
  `.tsx` modules to Bloom 2.0 `.bloom` files (ADR 0002, phase D). It covers views, screens and
  routes, a file's TS imports kept in migration mode, className through the codemod's table, and
  `toElement`/`Embed` from the language's core entry. This is the `bloom_migrate` crate.
- `--write` writes every module that migrated or needs review (`// bloom: review` markers) as
  `X.bloom` and `X.d.bloom.ts`, then removes `X.tsx`. Every file is written and read back before
  any TS is removed. A file that cannot be read or written is refused on its own, and the rest of
  the batch goes on. After writing, a module that does not check against the batch's `.bloom`
  modules is migrated once more. If a route still does not check, it goes back to its TS, refused.
  Any other module stays written, with a warning.
- Only `.tsx`/`.ts` modules are migrated. A `.bloom`, `.d.ts` or `.d.bloom.*` file named on the
  command line is skipped. `--write`, `--report` and `--print` are rejected on other commands, and
  `--check` is rejected without `--from 0.x`. `--report` lists what stays TS and why.
