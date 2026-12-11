---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `web.signedIn` in bloom.json (`{ "storage": "oxy.auth.v1", "anyOf": ["sessionId", "userId"] }`): the web build's page marks its root `data-bloom-signed-in` before any script of the app runs when that `localStorage` key holds JSON with one of those fields set, so a first frame a document origin rendered for signed-out readers is hidden from a signed-in one by a style and never flashes. The script is the build's own, so `web.security`'s policy allows it by its hash and the origin needs no inline script; `bloom check` names a mistake in it (B0811, B0812).
