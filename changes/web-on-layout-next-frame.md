---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.onLayout` hands the view's frame over in the next animation frame, never inside the `ResizeObserver`'s callback: an app that writes from it (Ask Alia's caption sizing its sweep to the phrase, its rail's offset) changed what that observer or Alia's light's watches inside the callback, the browser's "ResizeObserver loop completed with undelivered notifications". Two layouts before a frame tell the last.
