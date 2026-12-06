---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- DOM: the compact window's reveal drawer (`AiChatShell`, and `AppShell(drawer: .reveal)` which is a configuration of it) is drawn the same in every app, Gemies' way: the page slides aside by the sidebar's width as a card, the theme's 12 above and below and 24 round, with the card's shadow, the sidebar uncovered full height and what is left of the page the scrim. The shell no longer takes `revealGap`, `navInset`, `navInsetBlock` or `revealFramed` (and `AppShell` no longer has `revealGap`, `drawerInset` or `drawerInsetBlock`): they made Mention's drawer a different one (a flat page, a sidebar inset 4 and 8, a page 20 further). The room the page keeps above and below while it slides is the theme's `--bl-panel-gap`, so an app's `paneGap` (Mention's gutter 8) is the docked page's from 768 only. A test builds Gemies' and Mention's compact shells and compares every property of every part, with the declared differences listed.
