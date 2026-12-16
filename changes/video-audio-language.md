---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `Video(…).audioLanguage(_ language: String?)`: the language the reader hears by default (BCP 47; an app passes its UI language) on an
  HLS stream with more than one audio rendition (`EXT-X-MEDIA:TYPE=AUDIO`). The stream plays the language the reader chose last on this
  device if it still has it, else the rendition whose language matches this one (its full tag, then its primary subtag, in any case), else
  its own default rendition. Web, Android and iOS.
- The player's settings menu has an Audio submenu next to Captions on the web, Android (phone, tablet and TV) and iOS: one row per audio
  rendition of the stream, named as its playlist names it (else its language), shown only where the stream has two or more. Choosing one
  switches the audio without restarting playback or losing the position, with Auto quality and with a chosen rendition, and is kept on this
  device by language (never by position): localStorage on the web (the player works with storage blocked), the app's preferences on Android,
  `UserDefaults` on iOS. A stream with one audio track looks and plays exactly as before; side-loaded captions are untouched.
