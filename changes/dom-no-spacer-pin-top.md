---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- No pseudo-element spacer above a scroller's rows: the room a toolbar leaves above them is the scroller's own padding again. A pinned row's sticky `top` counts from the scroller's content box, after that padding, so a padded scroller (a panel's column, the compact pane, a sheet) says where its pinned rows hold with `--bl-pin-top` (0, the content already starts at the toolbar's foot) and the document's scroller, the window, holds them at the toolbar's foot. The first row of a list is no longer under the toolbar and the strip.
