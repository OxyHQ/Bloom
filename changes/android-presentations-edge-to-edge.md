---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: every presented window (the media viewer, sheets, dialogs and their panels, `Dialogs`' alerts, the fullscreen video, the
  keyboard overlay) is edge to edge through one implementation, `PresentationWindow`: it covers the display, its backdrop goes on
  under the status bar, the camera cutout and the navigation bar, the bars are transparent and their glyphs follow the backdrop (light
  over the media viewer), and the app's own glyphs are back when it closes. A dialog window is floating, so without drawing the bars'
  backgrounds the system painted both bars solid black over the media viewer (Mention). A source rule holds every window the runtime
  opens to `PresentationWindow`, and `PresentationWindowTest` checks it on a device.
