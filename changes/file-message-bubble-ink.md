---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '`messageMediaOutgoing`'
---

- `FileMessage` takes the ink of the bubble it sits in: its `tone` is now optional, and left out it is the bubble's, which the bubble
  sets for its content (`messageMediaOutgoing`, an environment value). Conversation's person's bubble sets it, so a file chip in
  it is in the bubble's on-primary ink with no argument, and a bubble an app draws itself sets `.environment(messageMediaOutgoing,
  true)`. A `FileMessage` given its `tone` is drawn as before.
