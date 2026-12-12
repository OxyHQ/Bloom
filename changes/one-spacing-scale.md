---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- One spacing scale for every padding, stack spacing, gap, inset and corner: the 4-point steps gain the half-steps `xsPlus` (6), `smPlus` (10) and `mdPlus` (14), on `space` and `corner` alike, and `spec.steps` names the modifiers that take only a step. A number written there (`.padding(.horizontal, "13")`, `.corner("15")`) is B0511, which names the nearest step and rewrites to it (`bloom fmt --fix-only`); a bare number is B0502 with the same fix. A computed number and an app's `defineTokens` name still go. Android's `Space` and `Corner` are generated from the spec (`Scale.generated.kt`, with `concentric`), as the web's and iOS's scales are; iOS gains `Scale.concentric` and the web `concentric`, one rule for nested corners (the outer corner less the padding, a pill staying a pill). BloomUI's own numbers are steps now (UsageCard's column geometry is its own tokens; PowerSelector's 30 and 28 are `3xl` and `2xl`). Docs: [the spacing scale](docs/spacing-scale.mdx).
