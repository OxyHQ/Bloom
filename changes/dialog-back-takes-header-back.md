---
package: '@oxy.so/bloom'
bump: minor
section: Changed
---

- Android Back and Escape on a `Dialog` whose header shows a back button (a screen's
  `useDialogHeader({ onBack })`) now do what that button does, a step back inside the dialog,
  instead of closing the whole dialog. With no back button they close it as before.
