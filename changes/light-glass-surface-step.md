---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A glass in light mode is no longer a white blob: its veil is the theme's background one surface step toward the foreground (the
  step `surfaceFillOn` takes) at 0.72 (`spec.glass.light.step`, `--glass-step`), as the React original's surface buttons were; the
  web, Android and iOS read the same numbers. Dark mode and floating panels keep their veils.
