---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.fullScreenCover($open, Gallery(items))` draws on Android: the runtime's `GalleryCover`, as the DOM draws it. A pager of the pictures fitted to 0.9 of the screen at `.mediaCorner`, a tap, Back or a vertical drag past 0.15 of the screen closing it, two fingers zooming to 3 and one panning while zoomed; the "2 / 5" pill with the dots or the strip, the alt text, and Share through the system's chooser. The backdrop is the kit's 0.92 dim (no blur in the app's window), the theme's background with `.style(.page)`. It was emitted as a parameter of the view, which did not compile.
