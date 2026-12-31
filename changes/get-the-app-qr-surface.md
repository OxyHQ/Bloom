---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: the QR card showed a box of another tone around its code, a defect in every app that shows it'
---

- `GetTheAppQR`: the code is drawn on the card itself (`QRCodeView`'s default `.surfaceFill`, what a `Card` gives what it holds), not on
  `.raisedFill`, the level above the card, which showed as a lighter box of its own inside the card in the corner and in the dialog.
  `QRCodeView`'s `fill` says so: leave it on `.surfaceFill` for a code on a card.
