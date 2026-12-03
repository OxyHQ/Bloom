---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- `Dialog` and `surfaces.present` take `dismissOnBack`: whether Android Back and Escape close the
  dialog, apart from a backdrop tap and a drag (`dismissOnBackdrop`). It defaults to
  `dismissOnBackdrop`, so nothing changes for a dialog that does not set it. A sign-in sheet that a
  stray tap must not close can still close on Back (`dismissOnBackdrop={false} dismissOnBack`).
  `BottomSheet`'s `onDismissAttempt` now receives the reason (`'back'`, `'backdrop'` or `'drag'`).
