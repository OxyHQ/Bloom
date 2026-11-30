---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer (ADR 0004, the web without React): `bloom build web --renderer dom [--view Module/View]`
  and `Options.renderer` (`renderer: "dom"` in the addon's options). A view compiles to a function
  called once over signals, its state reads bound where the body places them, `if`/`switch` as
  keyed branches and `for` as a keyed list; everything else is the TypeScript backend's output. The
  runtime (signals, branches, lists, the first BloomUI nodes and modifiers, the theme's stylesheet
  and `BloomDomHost`, the React interop host) is the compiler's, written to `.bloom/dom/`. What it
  does not draw yet is B0960; what needs React is B0961. On ADR 0004's bench screen (CPU ×4), the
  page's JS is 10.9 KiB against the React path's 2,829 KiB, ready in 73 ms against 1,062, INP 32 ms
  against 152.
