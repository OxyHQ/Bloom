---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM draws `.link(href)` on a stack or a text: a real `<a href>` around the view that takes no room (`display: contents`), so the browser shows the address, opens it in a tab on a middle click or a held modifier key, copies it from its menu, and Tab and Enter reach it. An address with a scheme (`https:`) opens in a tab of its own, and a text is Bloom's inline link (the primary ink, underlined, replaced by its `.foreground()`). The view's own `.onPress` takes a plain click or Enter in place of the opening (an app's own route push) and the browser keeps every other click; `none` is no link. `NavigationLink(route)` stays the way to link to a screen of the app.
