---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The web and Android draw `Dialog(…).presentAt(base, { sm, md, lg, xl })` (it was B0960 on the web and not drawn on Android), resolved
  when the dialog opens and kept until it has gone: `.center` the card, `.bottom` Bloom's bottom sheet flush with the window's foot (the
  grabber its first row, a pull down closes it unless `.dismissOnBackdrop(false)`, at most `.maxHeightRatio` of the window, 0.9),
  `.left`, `.right`, `.start` or `.end` a side sheet the window's height on that edge (`start` and `end` follow the writing direction),
  460 wide (or `.frame(width:)` on the web) and never closer than 24 to the other edge, 28 round on the corners away from its edge,
  sliding in and out over 280 ms. A map names the placement from each breakpoint up, its base below the first:
  `.presentAt(.bottom, { md: .right })`. The map's values may be written as tokens (`{ md: .right }`), each checked against `dialogPlacement` as the base is. On Android a dialog's centre is
  the centred card from `md` (480 at most, growing from 0.96) and a detached sheet on a phone, as before.
- The web and Android draw `.dialog($open, Dialog(…))` (B0960 on the web, unsupported on Android): the dialog presented from the view
  while the binding holds, as `Dialog(…).presented($open)` is, in the view's theme.
