---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.animation(_:value:)`'s size no longer feeds its own observer: while the resize plays the runtime stops watching the view, so the frames it writes are never answered (the browser's "ResizeObserver loop" error, and Alia's light following every frame of an "Ask Alia" caption change), and it watches again where the view rests.
