---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android draws `Command` and `Kbd` as the DOM does (`Command.kt`, `Kbd.kt`). The palette is Bloom's dialog (a phone's sheet,
  560 wide at most) with the 52 search row over a scrolling list of its groups and commands: an icon, the label over its
  `.subtitle`, the `.shortcut`'s hint, a `.disabled` command shown at half and skipped. Typing hides what does not match (the
  label, the subtitle and the `.keywords`, or the app's `.filter`; `.query` hands the text over) and the groups left empty,
  starting over each time it opens; the group titles and the empty line are decided in the first frame. A press closes the
  palette and runs the command once it has; the keyboard's search key runs the first command shown. `Kbd` draws a pill for
  each chord of the text, `then` between the steps of a sequence, `.size(.sm)` a rung smaller. Before, a build that used them
  stopped at an uncovered node.
