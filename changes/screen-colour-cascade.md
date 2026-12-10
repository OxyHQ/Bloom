---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A screen's colour cascades from where it is set. On the DOM, a view that is its own screen (`.title(…).colorPreset(…)`, a profile's
  connections or about page) claims the page and the shell, so the background, the sidebar and the bars are no longer the app's colour
  under a screen drawn in the profile's; a screen whose colour is none (`.colorPreset(none)`, a profile with no colour) claims nothing
  instead of the default preset, so the app's colour reaches it. On Android, a screen's `ColorScope` is a claim the app's root scope
  takes while the screen is in front, outside a Deck panel and a sheet (`claim = true`), so the bars around it take its colour too.
  `theme-cascade-guard.test.ts` holds the runtime to it: only the theme engine declares the theme's colour variables.
