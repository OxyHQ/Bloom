---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `WebContent` hosts a media service's player: `permissions` takes `.autoplay` (the player a press outside it asked for plays at
  once; Android plays its media without a gesture), `.encryptedMedia` and `.pictureInPicture`, and `referrer:` is the
  `Referer` Android asks the page with (YouTube's player refuses a page asked with none; the web's frame already sends the
  page's origin). Mention's inline YouTube, Vimeo, Spotify… players.
