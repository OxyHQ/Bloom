---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A post's action (`Action(.like, "Like").count(3).active(true)`) is Bloom's Button on the web and Android (ADR 0015): plain and compact, its
  ink the neutral tint at rest and its tone's when it is on (`.selected`), over a picture the media's ink; the bar only lays the actions out
  (bled by the compact Button's padding, 10) and sizes their glyph and their tabular count, and the pop and the count's roll stay. The
  action's own `<button>`, padding, pill, colours, press wash and focus ring are gone. A suggestion card's action is an outline Button in the
  accent. Both leave one-button.test.ts's list.
