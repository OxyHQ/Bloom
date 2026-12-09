---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A destination can be a person's picture instead of a glyph (an app's Profile, the reader's own avatar): `Tab(…).avatar(DestinationAvatar(url:name:loading:))` in the bottom bar and `SidebarNavItem(avatar:)` in the sidebar (expanded, collapsed rail and `SidebarRail`). It is Bloom's `Avatar`, round and the same size as the glyph (20 in the glass bar, 24 in the bare one, 18/22/24 for the sidebar row sizes). With no `url` it shows the initial of `name`, with neither Bloom's empty avatar, and while `loading` a skeleton circle. A selected avatar looks the same: the row's fill or the tab's pill shows the selection, as for any glyph. Works on the web and Android, and the spec lists `avatar` among `Tab`'s modifiers. A tab with `icon: "avatar"` alone now draws Bloom's empty avatar, not a flat disc.
