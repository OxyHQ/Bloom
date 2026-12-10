---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a `-> View?` function gives back the lambda that draws its view, or `null` for none, so a caller tells the two apart: a profile's `storyAvatar: storyRing()` is none when the account has no stories, and `if let story = storyAvatar` no longer took the story branch and drew nothing in place of the avatar. Drawn where it stands, the call draws its view when it gives one (`f()?.invoke()`).
