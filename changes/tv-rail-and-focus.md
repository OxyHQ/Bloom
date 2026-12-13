---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android TV: a screen in front always has the focus (its `.defaultFocus()`, else its first view, as soon as a focusable view joins it:
  no timer), so a page with the rail hidden (a player, a channel) never leaves the D-pad with nothing to move.
- Android TV: Back never shows the player's controls: the first Back hides them when they are shown, the next leaves the player.
- BloomUI: `TVShell`'s rail marks the destination in front with a short accent bar while closed, its rows run across the open drawer,
  and the drawer opens and closes on the `expand` motion.
- BloomUI: `TVShell`'s rail runs its surface to the screen's edge with its content at a 24-point keyline (`TV_RAIL_INSET`), and grows
  into the drawer as one rail (its width on the `expand` motion, the names it reveals clipped to it).
