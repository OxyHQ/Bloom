---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom lsp` checks for one platform when the editor names it (`initializationOptions.platform`, the
  `bloom/setPlatform` notification: `web`, `android`, `ios`, or none for each platform's): only its `#if os(…)`
  branches are read, and a module's platform files resolve for it (`Row.web.bloom` on the web; `Row.android.bloom`,
  then `Row.native.bloom`, then `Row.bloom` on Android), as the builds pick them; the checker resolves `./X` the same
  way whenever `Options::platform` is set. The VS Code extension's status bar chooses it (kept per workspace,
  `bloom.platform` until then).
