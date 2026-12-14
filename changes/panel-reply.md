---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: changed
approved: "the owner, 2026-12-14 (Mention's missing reply composer, relayed by the coordinator): a screen's declared .reply(…) has a place at every width, as the original Mention's post page held its composer at the main column's foot; global because a declared mode with no surface is a hole in the toolbar contract, not a look an app picks"
---

- The web: a screen's `.bottomToolbar(.reply(…))` now stands at the main panel's foot where BloomUI's `AppShell` draws no bar (from `md`
  in the compact page, from `lg` beside the columns, or an app that gives it no `bar`). Before, the mode was declared and the app's bar
  followed it, but that bar is the compact width's, so on a tablet or a computer the reply had nowhere to appear (Mention's post page).
  The shell draws it (`PanelReply`) above the panel's action and footer, only while the screen in front declares `.reply`; in every
  other mode it is none and takes no room. Android's stack draws its one toolbar at every width and is unchanged.
- `BottomBar(…).inPanel()`: the bar at the foot of a panel whose shell draws no bar. It reads the same channel as the app's bar and draws
  only `.reply` (the same pill, avatar, Expand and Send); every other mode is none and out of the layout, and it publishes no page inset
  (`--bl-bottom-bar-inset` stays the app's bar's). The docked chat shell's rule that hides the compact tab bar from 768 leaves it.
  `docs/toolbar-contract.md` §10.
