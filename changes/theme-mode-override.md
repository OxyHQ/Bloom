---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- `BloomThemeProvider`'s `modeOverride` (`'light' | 'dark'`): a temporary appearance for the whole
  app, drawn in place of the selected mode while it is set. The selected mode (`useBloomTheme().mode`,
  `setMode`, `onModeChange`) and its persistence are untouched, so clearing the override returns
  to what the person chose. Mention carried this as a local patch on 23.11.1.
