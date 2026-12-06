---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `SidebarNavItem(href:)` and `SidebarLogo(href:)`: on the web a destination (docked panel, drawer and rail) and the logo are real links (the address on hover, a new tab on a middle click, a held modifier key or from the menu, crawlable), the selected one `aria-current="page"`; a plain click or tap is still the item's press, so the app navigates as it did.
