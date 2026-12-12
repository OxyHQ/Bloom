---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- Jumbo emoji. `String.onlyEmojiCount(max:)` says how many emoji a text is when it is nothing else (whitespace aside): `"😂".onlyEmojiCount(max: 3) == 1`,
  `"hi 😂"`'s is 0. It reads user-perceived characters (ZWJ sequences, skin tones, flags, keycaps and U+FE0F each make one emoji, a text-style `❤` is
  not one), the same rules over one generated table (`generate:emoji`) on the web, Android and iOS, each held to one corpus
  (`compiler/conformance/emoji-only`), and answers a text longer than 24 UTF-16 units per emoji with 0 without reading it. BloomUI's `JumboEmoji`
  module draws one to three emoji alone large: `jumboEmojiCount`, `jumboEmojiFont` (display-2 for one, display-3 for two or three) and the `JumboEmoji`
  view. `Conversation`'s `ThreadBubble` takes the message's `words`: a message that is only one to three emoji is drawn large with no bubble behind it.
