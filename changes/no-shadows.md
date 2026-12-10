---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- Nothing casts a shadow (ADR 0015, the owner's call): the glass loses its inner dark band (`--glass-ring`, `spec.glass.ring`, Android's
  ring in the glass shader), an elevation is the surface's hairline (`--surface-elevation-*` are gone: a card, a toast, a suggestion card,
  the chat drawer and the deck's columns draw `--surface-hairline`), and the switch's thumb, the slider's rail, thumb, fill, dot and bubble,
  the checkbox, the radio, the select and the filled tabs draw no shadow; focus rings and hairlines stay.
