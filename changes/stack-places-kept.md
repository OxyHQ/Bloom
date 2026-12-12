---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- A stack's places stay as they were left when an app's own navigation opens them again: Home pressed in the sidebar or the web's bar
  from Explore or Clips was a new Home under the browser's history (its skeleton, its feed read again, the scroll at the top), while Back
  showed the kept one. On the web the root and each tab's page pushed anywhere in the stack are now the screen they already are, from the
  first frame (the same nodes, no `.task` run again, the document where it was left), and the press is still an entry of the browser's
  history. `NavigationStack(destinations:)` names the app's other places (the ones its sidebar or a bar it draws with `BottomBar` opens):
  each is kept the same way once shown, and comes back at the address it was left at (Clips at the reel in front). On Android and iOS a
  destination held under the screen in front comes back with the screens over it gone; iOS's `push` of a tab's route chooses that tab with
  its own stack, and of the root pops to it.
- The tab in front pressed again on the web does what Android's does: scrolled down, its page goes back to its top; at the top it is the
  tab's `.onReselect`; over a screen pushed on it, it pops to its page.
