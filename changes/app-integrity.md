---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `AppIntegrity` in the standard library: the platform's word that this is the genuine app, for a server that asks for it
  (Oxy's app assertions). `AppIntegrity.method` (`.playIntegrity`, `.appAttest`, `.unsupported`) and
  `AppIntegrity.playIntegrityToken(cloudProjectNumber:requestHash:) async throws -> String` with `AppIntegrityError`
  (`.unsupported`, `.unavailable(code)`, `.refused(code)`). Android runs Google Play Integrity's standard request
  (`com.google.android.play:integrity`, linked only into an app that names the module), the token provider prepared once per
  cloud project and prepared again when Google invalidates it. The web is `.unsupported` (a browser proves its site by `Origin`); iOS is
  `.unsupported` until App Attest.
