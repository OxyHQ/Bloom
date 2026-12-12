---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- The web runtime's colour and paint engine is typed source again (`runtime/web/src/paint-engine`, recovered from the React kit
  it was bundled from), bundled with each page instead of shipped as a hand-edited bundle (`paint-engine.generated.js`, gone).
  It answers exactly as the bundle did for every preset in both schemes and for seeds over every variant and contrast. A page
  loads less of it first: the presets' catalog (their names, families and descriptions) is not in any page, and a seed's
  solving (`.seed`, a tuned preset) is loaded when a view first asks for one (at once when the page's own colour is a seed,
  else once the first screen has settled).
- Android's and iOS's preset palettes and the Bloom colour engine's goldens are written from the same engine
  (`runtime/web/scripts/paint-engine/native.ts`), and CI fails a `*.generated.*` file changed without its generator.
