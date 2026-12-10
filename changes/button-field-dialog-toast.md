---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A dialog's close is Bloom's Button (a glass circle with the close glyph), a toast's action and close are Buttons (plain, compact; the close
  icon-only and round), the error boundary's retry is a solid Button, and a text field's actions (the clear ✕, the reveal eye, a collapsed
  search's toggle, a floating search's glass cancel) are icon-only round Buttons (ADR 0015). Their own CSS, sizes, hover and press states
  and the `--bl-tf-action-*` and `--bl-dialog-action-fill` paints are gone.
