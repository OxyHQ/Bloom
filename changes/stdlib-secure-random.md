---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `SecureRandom` in the standard library: `bytes(_:)`, `string(length:alphabet:)` (uniform over the alphabet, RFC 7636's unreserved characters by default), `hex(byteCount:)` and `base64URL(byteCount:)`, and `base64URLEncoded(_:)`. The web, Bun and Node draw from `crypto.getRandomValues`, Android from `java.security.SecureRandom`, iOS from `SecRandomCopyBytes`; no weaker fallback.
