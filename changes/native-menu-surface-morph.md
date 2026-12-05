---
package: '@oxy.so/bloom'
bump: patch
section: Changed
---

- Android native: a `Menu`, `Submenu`, `ContextMenu` or select opens as one glass surface that goes from its trigger's rectangle and corner to the menu's (the press's square for a context menu), with the trigger fading out under it and the rows entering over the second half; closing runs the same progress back into the trigger. It used to be a drop that left the trigger, rose above it and grew into the panel. React Native's glass trigger keeps the engine's lobe morph.
