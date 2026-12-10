---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- `Segmented` is a ButtonGroup of Buttons (ADR 0015) on the web and Android: each option a plain Button, the chosen one `.selected`, standing
  on the island's selected pill (the theme's muted fill, one rule for any chosen Button in a group); `.style(.plain)` draws no island; its
  sizes are the group's (`xs`, `sm` compact, `md` regular, `lg` large). Its track, sliding thumb, size table and own type are gone, and
  with them the thumb's ResizeObserver and frame. `ButtonGroup(…).size(…)` takes `compact`, `regular` and `large`.
