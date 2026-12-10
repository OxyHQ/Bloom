---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The stories viewer holds still while the app keeps something open over it (`storyViewerHold`, `StoryViewerHold(held:)`, read
  in the viewer's body: a question's answer sheet and its keyboard no longer run the story on under them), and a story's card opens
  it full screen as the ring does (`StoryTileButton(user:content:label:)`, unfolding from the card).
