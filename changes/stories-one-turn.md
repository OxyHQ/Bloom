---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- BloomSocial's stories viewer turns to the next person the same way whatever moves it: the end of a person's last story, a tap past
  it or back from their first, the arrows and the keys turn the cube as a swipe does, onto the very page that was drawn beside it.
  The pager's pages read the person in front, their item and the opener's start only where they use them (`StoryPage` takes
  `people` and its `index`, its body keeping the person and the item), so a turn no longer built the page it turned to anew, blank;
  a step lands on the story the person's page already shows (`storyShown`, `storyLanding`), and each person stays the same value
  while unchanged (`storyKept`), so a highlight read while the viewer is open no longer starts the story in front again. The tray
  keeps the person it opened at as the viewer's start (`front` only follows the person in front, for the fold back).
- Android: a matched sheet whose source changes while it is up (a story viewer's person in front, `.glassID(front, scope)`) hands
  its close to the new source and stays as it is. It unfolded from the new source again over a still copy of itself, hiding the
  stories viewer's turn: the end of a person's last story seemed to jump to the next. Whether it is matched is settled when it opens.
