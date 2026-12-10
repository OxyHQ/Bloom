---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- One Button (ADR 0015, phase 2): `.size(.compact | .regular | .large)` (32; 36, 44 under touch; 44, 52 under touch), `regular` by default on
  the web, Android and iOS, the older rungs (`xs` … `xl`) still drawn; `.shape(.squircle)` (CSS `corner-shape: squircle`, Bloom's superellipse
  on Android, the continuous corner on iOS) and `.shape(.rounded)` (30 % of the height) beside `.pill` and `.circle`; `.selected(on)` (the
  toggle's state, `.pressed` its older name), `.fullWidth()` and `.badge(…)` on a Button. A glass Button keeps the size it asks for (glass no
  longer forces one). `FAB` is a Button configuration (the accent's tinted glass, `xl`, a squircle) and draws nothing of its own. A wider
  token set takes an environment value (`.controlSize` reaches a Button's `buttonSize`). `ButtonGroup` stands at `regular` by default.
