---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The DOM runtime the compiler embeds gains `dock.ts` (a pinned row tells its screen's top toolbar when it docks), and the stylesheet
  keeps the dock's rules for a page whose bundle holds `bl-dock-mark`. A Rust test pins the Kotlin half (the 12dp lead, the scrim out
  and the surface fill in as the list's first pinned row docks) to the DOM's lead.
