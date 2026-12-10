---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomSocial's stories can share a post or a clip, as Instagram shares a reel: `StoryKind.shared` with `StoryItem.shared` (`StoryShared`: its author, picture, clip, shape, length and words, and where its card sits: its height, its width share and its turn). The viewer draws the card over the story's colour, else over the post's own blurred, darkened picture; a clip plays inside it, muted as the viewer is (the sound button turns it on, `storyHasSound`), its author and its length at the top; "Watch full clip" (a post: "View post") under the author's name and a press on the card open it, its author's name opens them, through the app's `storySharedActions` (the viewer closes first); a post the reader may no longer see is "This clip isn't available". `StoryPreview` draws the card for an app's editor; `storyCardWidth`, `storyCardAspect`, `storyCardBias` and `storyClipLength` are its rules.
