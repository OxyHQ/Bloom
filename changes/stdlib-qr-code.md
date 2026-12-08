---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `QRCode.encode(_:correction:)` and `QRCodeView`: a QR code of a text in pure Bloom (byte mode over UTF-8, levels L/M/Q/H, versions 1 to 40, the mask of lowest penalty), checked against `bloom run go`'s encoder and node-qrcode, and a view that draws its modules in rows of boxes (flow layout only), black on white with the quiet zone.
