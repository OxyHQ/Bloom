---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom run atrium [--lan] [--port N] [--platform android|ios]` (ADR 0005, D4): compiles the package
  to an Atrium bundle, serves it from a dev server behind a per-run token, prints a QR code and the
  `atrium://host:port/session#token` link, and recompiles on every save (the app long-polls
  `/poll?rev=N`; a compile error is sent too). The server refuses a request with a browser
  `Origin` or a `Host` it does not answer to, and listens on the loopback unless `--lan`.
  `bloom ir --atrium --out <dir>` writes the bundle (`manifest.json`, `ir/<sha256>.blir`).
  The QR encoder is in `bloomc` (byte mode, level L, versions 1 to 10), checked by decoding its
  output for every mask and size with a reader.
