---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `toast(…)` on the DOM runtime (`$toast`, `src/dom/toast.ts`), with the same call and semantics as Kotlin's: the callable and `toast.success`, `.error`, `.warning`, `.info`, `.loading`, `type:`, `description:`, `duration:` (3000 ms; none for `loading`), an `id:` that replaces the toast on screen, `dismissible:`, and `toast.dismiss(id)`. One labelled live region (`aria-live="polite"`) made by the first call; an `error` toast is `role="alert"`, the others `role="status"`; a stack of the last three (the ones behind are the front toast's height in one grid cell, 8px higher each); timers that pause on hover and focus; close button, Escape and a touch swipe; reduced motion; above the safe area and, with CSS anchor positioning, above the tab bar or the composer; above every surface, a modal's too. The rules are a `/*needs:bl-toast*/` part and the code is tree-shaken out of a page that never calls `toast`. See [toast on the web](../docs/web-toast.md).
- `action:` with `onAction:`: a button on the toast that runs and takes the toast away, on the DOM and on Kotlin (`BloomToast.action`).
