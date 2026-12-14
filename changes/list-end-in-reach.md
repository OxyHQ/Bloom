---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-15: a list whose first page does not fill the screen asks for its next page (Mention: For You showed two posts and scrolling loaded nothing)'
---

- `.onEndReached` on the web asks for the next page when the end of a list is in reach and there is something to ask, whichever came
  second. A list too short to leave the end's reach (a feed's first page of two posts) was told where its end was once, when its
  handler was empty (the next page is none while a read is in flight), so the next page was never asked for and scrolling did
  nothing; a page that landed with no new row left the end in reach the same way. The handler coming back, and rows added or
  removed, now put the end in front of the observer again, and a length is marked as asked only when there was a handler to ask.
