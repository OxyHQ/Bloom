---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- bloom.json's `web.security` gives the web Worker (ADR 0013) its security headers: `nosniff`, `X-Frame-Options: DENY`, HSTS and a `Referrer-Policy` on every answer, and on every page a Content Security Policy of the page's own origin, the sources listed per directive (`connect`, `images`, `media`, `fonts`, `scripts`, `frames`, `workers`) and the SHA-256 of each inline script of the build's own page, read once per isolate (a script the document origin merges in is never hashed). `sensitive` (an identity provider) adds `no-referrer`, `form-action 'none'`, every powerful feature off and `Cross-Origin-Resource-Policy: same-origin`; no `Cross-Origin-Opener-Policy` is sent. `bloom check` names a mistake in it (B0811), a keyword source (`'unsafe-eval'`) among them.
