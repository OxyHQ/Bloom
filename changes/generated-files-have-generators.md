---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Every committed `*.generated.*` file has its generator again, and the guard that fails a hand edit has no exception left:
  the Markdown parsers are typed source (`runtime/web/src/markdown-parser`, recovered from the React kit they were bundled from,
  answering as the bundle did) instead of `markdown-parser.generated.js`; iOS's theme data (Presets, Tokens, Constants,
  EngineTables) and the Bloom engine's preset labels are written from the paint engine (`scripts/paint-engine/native.ts`); the
  compiler's token-parameter table from the spec (`compiler/scripts/generate-token-params.mjs`, which adds the parameters the
  spec gained since it was last written). The glyph set (`glyphs.ts`), the runtime's named glyphs (`icons.ts`), the compiler's
  table of the language's entries (`entries.rs`) and the codemod's tables (`classnames.json`, `entries.json`), whose generators'
  sources are gone, are plain source.
