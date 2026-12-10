---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `BreadcrumbItem(…).hoverMenu { Item(…) … }`: a menu of related pages on a breadcrumb item, as the kit's
  `HoverNavigation` was. On the DOM it is Bloom's menu (the panel `Menu` draws, now `menu.ts`'s shared `menuPanel`) that
  opens while the pointer rests on the item (400 ms) or keyboard focus lands on it, stays while the pointer travels onto
  it, closes 150 ms after the pointer leaves both, and closes at once on a press of the item, which still goes where it
  goes; ArrowDown and ArrowUp move into it, a touch opens nothing. On Android a long press on the item opens it. The spec
  types `.hoverMenu` as a builder of rows (it was a TypeScript value no backend drew, B0960).
