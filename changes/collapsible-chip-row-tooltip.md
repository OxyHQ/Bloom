---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The web and Android draw `Collapsible`, `ChipRow` and `Tooltip` (they were B0960 and unsupported), as the kit drew them:
  - `Collapsible(open) { … }`: its content, shown while `open` is true (the screen draws the trigger). It opens by its height (on the web its grid row, nothing measured) while the content fades in, over the kit's 300 ms ease-in-out or, on the web, `.revealMotion(.present)`'s (Android plays the kit's); reduced motion (Android: animations off) opens it at once. Shut, it takes no room and nothing in it takes the focus or a press (`inert`, hidden from assistive technology), and the focus inside it goes back to where it was; open and at rest it stops clipping. `.revealsOnAppear()`: drawn open, it opens from nothing. `.keepsMounted(false)`: its content leaves the page once it has shut.
  - `ChipRow { … }`: its chips in a row that scrolls sideways, 8 apart (`.spacing`), a group named by `.label`, with `.ringInset` of room on every side for a chip's focus ring (4) and `.contentInset` more at both ends. On the web its ends fade over 18 where there is more to see, by the row's own mask moved by a scroll-driven animation (nothing measured, no view over the chips), and a mouse drags it; Android draws no fade, as the kit's native row.
  - `Tooltip(trigger, content)`: `.help`'s bubble around a trigger that keeps its own box, in the kit's sizes (`.size(.sm)` 12 on 16 medium 6 by 10 in with an 8 corner, the default; `.md` 14 on 20 medium 8 by 12 in with a 10 corner). On the web it shows once the pointer rests on the trigger (a desktop's 1 s, or `.openDelay`), at once for the keyboard's focus and never for a touch, under the trigger or `.side(.top)` above it; a view can be its content. On Android a hold past the long-press time shows it. `.presented($open)` shows it while true and is told when the pointer, the focus or a hold shows or hides it.
