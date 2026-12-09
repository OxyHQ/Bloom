---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `ColorPresets.bloom`'s lists (`colorPresets()`, `handleColorPresets()`, `premiumColorPresets()`, `namedColorPreset(_:)`) are the runtime's own: the standard library's `colors.ts` re-exports them from `@oxy.so/bloom-language/dom` (the paint engine's registry, `theme.ts`), which every DOM build, `bloom dev web` and `bloom test` resolve to the copy embedded in the compiler. It imported `@oxy.so/bloom/color-presets`, a module of the React kit that is gone, so an app's `bloom test` failed wherever nothing stale was installed (Mention's beta deploy). The build's and the dev server's `./colors` redirects go.
- The standard library's React forks of `system-dialogs.ts` (`@oxy.so/bloom/surfaces`) and `illustration-canvas.ts` (`@oxy.so/bloom/theme`, react-native-svg) go with the kit: the DOM's are the files themselves, and a `.web.ts` an older compiler wrote is removed. A test fails if anything the compiler embeds (the standard library, the DOM runtime, the text helpers) names `@oxy.so/bloom` or one of its entries.
- `bloom check` reads the runtime's own specifiers (`@oxy.so/bloom-language/dom`, `/core`'s `defineTokens`, `/text`…) from the compiler's embedded copy (`.bloom/dom/` beside the standard library), as the build bundles them: with nothing installed every `defineTokens(…)` warned B0602 ("cannot find TS declarations"). `defineTokens` returns the table untyped, read as the foreign value it was written as in its file and in any file that imports it.
