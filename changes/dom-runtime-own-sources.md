---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- The DOM runtime no longer reads the React kit's source: its generator takes the colour and paint engine from the runtime's own
  bundle (`paint-engine.generated.js`) and the few values the kit computed from `scripts/dom/inputs.json`; the Markdown parsers and
  the glyphs are the runtime's own files; the design tokens it bakes are in `src/design-tokens/` and Bloom's faces in
  `assets/fonts/` (which the compiler embeds). The generated files are unchanged byte for byte.
