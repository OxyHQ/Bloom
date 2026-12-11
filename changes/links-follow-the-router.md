---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A plain click on a link to an address of the app (`.link("/@pepe")` with no `.onPress`, an absolute URL of the page's own
  origin, or any other `<a href>` of the page such as Markdown's) moves the page's stack instead of loading the whole page
  again, and a `.link` to this origin's URL no longer opens a new tab. Another origin, a path no route names, a modified or
  middle click, a `target` or `download` stay the browser's.
