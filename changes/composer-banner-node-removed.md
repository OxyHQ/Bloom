---
package: '@oxy.so/bloom-language'
bump: minor
section: Breaking
existing: unchanged
---

- The spec's `ComposerBanner` node is gone (`ComposerBanner("reply", "Ada", { preview, onClose })`, drawn by Android alone): no app
  wrote it. It is BloomUI's now, `import ChatComposer` and `ComposerBanner(kind: .reply, title: "Ada", preview:, onClose:)`, drawn on
  every platform. A `ChatComposer`'s `banner` option takes any view, this one included.
