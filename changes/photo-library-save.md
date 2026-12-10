---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `PhotoLibrary.save(_:name:mimeType:)`: a picture or a video the app made saved into the device's photos (Android 10 and later, in an
  album named after the app, no permission asked), or downloaded on the web.
- `MediaRender.join(_:music:)`: a song (`MediaMusic`: its file or address, its start and its length) laid under the joined clip in
  place of its own sound, a second sequence of Media3's composition.
- `choose(…, destructiveConfirm:)`: the first answer in the destructive colour (Instagram's "Discard" first), on Android, iOS and the
  web, where Enter then never takes it.
- BloomSocial's viewer shows a picture's or a video's caption (its `text`) at the card's foot over a shade, two lines at most
  (`storyCaption`).
