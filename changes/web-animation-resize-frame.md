---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.animation(_:value:)` plays a resize from an animation frame, never from its `ResizeObserver`'s callback: a change of the value reads the size it lays out in the next frame, before that frame is drawn, and plays from the size the view had. Started inside the callback, the resize set the view back to its old size there, a change Alia's light's observer (and every other round the view) heard in the same callback, the browser's "ResizeObserver loop" on Mention's Ask Alia launcher.
