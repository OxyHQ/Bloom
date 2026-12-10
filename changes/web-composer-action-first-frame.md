---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The composer's field makes room for its action from the first frame: the CSS sizes the room by the action's button (32, 36, 44 or 56), and the observers that confirm it (the action's room, the add button's) write in the next frame, never inside their callback. Gemies' composer (a 44 action) grew 52 to 60 once measured, under the page and inside Alia's light's and the bottom toolbar's observers, the browser's ResizeObserver loop.
