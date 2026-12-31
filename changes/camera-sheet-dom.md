---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- A matched sheet can grow from the menu that opened it. The web renderer
  supports `.menuStyle(.prominent)` and a sheet's `.backdrop(.clear)`.
  Focus returns to the same trigger even when resizing swaps the presenter.
- Disposing a camera preview stops late streams without interrupting the next lens.
  A disconnected lens disables capture even if playback is still starting.
