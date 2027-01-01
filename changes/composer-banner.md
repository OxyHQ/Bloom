---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`import ChatComposer` and `ComposerBanner(kind:title:…)`'
---

- BloomUI's `ComposerBanner` (`import ChatComposer`): what the next message is about, over the composer (a reply's quote, the message
  being edited with Cancel, what is forwarded, or a one-line note about sending), ported from the kit's code and drawn by the web,
  Android and iOS from one `.bloom` source. `ComposerBanner(kind:title:preview:icon:tint:onClose:closeLabel:trailing:)`: a 12-cornered
  row on the accent's wash with a 3-wide rail, the kind's glyph, the title over a one-line preview and a close button; a `note` drops
  the rail and the wash. `ComposerBannerKind`, `composerBannerGlyph`, `composerBannerLabel` and `composerBannerCloseWord` are its rules.
