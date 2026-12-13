---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- BloomUI's `GetTheApp` module: `GetTheAppQR`, "Scan to get the app" in the shell's corner of a wide web page (a card with the QR of the
  app's smart link; a press opens it large in a dialog; nothing on the native apps), with `getTheAppSize` and `getTheAppRoom`.
- `AppShell(corner:cornerRoom:)`: a view held at the window's bottom-trailing corner over the page in every layout, in flow (a layer of
  the shell's cell, sticky at its foot), with room kept under the context column.
- `QRCodeView(style: .dots, fill:)`: round dots and rounded finders in the theme's text colour on the surface the code is on, with a
  one-module quiet zone; `.plate` (black on white) stays the default.
- The scale tokens `'93'` and `'107'`.
