---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `ListItem(name).subtitle(handle)`: a person's line under their name (the kit's `ListPerson` `subtitle`), one line in the supporting type and colour, before the `.supporting` lines. Web, Android.

## Fixed

- A list row's title is the kit's `body-medium` (14 on 20) on the DOM, not 15, and its supporting text keeps its line breaks, as React Native's text does. Web.
