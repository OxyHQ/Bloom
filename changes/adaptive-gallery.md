---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '`.environment(adaptiveGalleries, true)` or `Gallery.style(.adaptive)`'
---

- Set `.environment(adaptiveGalleries, true)` on an app or panel to present its galleries over a dark, blurred view of the current screen. An explicit `.style(.overlay)`, `.style(.page)` or `.style(.adaptive)` takes precedence. A desktop window keeps its active image and keyboard navigation when resized. The thumbnail strip follows the current page and keeps the caption and count in view.
