---
package: '@oxy.so/bloom'
bump: patch
section: Performance
---

- ChatComposer and the messaging layout of ComposerPill share their microphone and send-button rules and dimensions. Updating a multiline draft in ComposerPill checks its content once per render.
