---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.borderColor(c)`: every edge's border colour, with no width, as a style writes one `borderColor` beside widths on some edges (Mention's reply elbow, `borderLeftWidth` and `borderBottomWidth`; a notification row's hairline below). Natively one `borderColor`, the tree React Native draws.
- Borders of edges that do not meet join one view (`.border(c, w, 'left').border(c, w, 'bottom')`), as paddings and corners do, so a corner between them joins too; a second border of an edge it already lines (or a reading-direction side beside a physical one) wraps the view, as before.
