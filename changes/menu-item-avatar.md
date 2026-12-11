---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A menu row's picture: `Item("Acme").avatar(DestinationAvatar(url: logo, name: "Acme"), .squircle)` draws Bloom's `Avatar`, 20 across,
  in the row's glyph place (the picture, else the initial of the name on its tint, the skeleton disc while it loads; round unless a
  silhouette is given, `.squircle` for a team or a workspace), as the kit's switcher rows drew a workspace or a person. The web's menu,
  Android's lens menu (the picture drawn in the row from the anchor's icon host) and its menu sheet draw it; the system menu on iOS
  draws its rows' title and subtitle without it.
- The web's menu draws a row's `.subtitle(…)`: the caption in the menu's quiet ink under the label, one column in the label's place
  (it was taken by the screen's toolbar before); Android's menu sheet draws it too, as its lens menu did.
