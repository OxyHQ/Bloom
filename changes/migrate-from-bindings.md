---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom migrate --from bindings [--passes toast,router,…] [--write] <paths…>`: modules already
  written in Bloom (shipped ones) get the binding passes `bloom migrate` gives a new module (toast,
  theme, query-keys, facades, shared-types, logger, icons, router, route-params), each kept only
  when the module still checks (`theme` drops an unread `let theme = useTheme()` and its import).
  Without `--write` it lists what would change.
