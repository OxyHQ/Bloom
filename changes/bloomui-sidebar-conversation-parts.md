---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomUI's `Sidebar` takes what the kit's conversation sidebar gives it, so an app composes its own rows into the one sidebar instead of drawing a copy: `contentPadding` (the expanded inset, 7 for a conversation sidebar), `contextualTopToolbar` (a selection's bar in the header row's place), `toolbar` (the tools under the header), `content` (the app's own rows after the destinations, hidden on the rail), `SidebarLogo(wordmark:)` (the app's name beside the mark, in a slot that collapses), and the secondary rows (`SidebarNavItem(secondary: true)`) drawn in the foot over the `footer`.
