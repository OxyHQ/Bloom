---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom run go` has Expo's terminal (ADR 0005, D4): a banner with the project and the runtime, the
  QR code in half blocks (black on white on any theme; plain glyphs with `NO_COLOR`, `TERM=dumb` or
  no terminal; left out, with the link, when the terminal is narrower than the code), the link and
  the address, a status line of the connected phones (`● 1 device: Pixel 10 Pro (android)`, or
  `◌ waiting for BloomGO to connect…`) and one line per rebuild (`› Rebuilt in 412 ms · 1 device`).
  A compile error is shown with every diagnostic and the last good bundle stays (and the app's poll
  now carries all of them, not only their count). On a terminal it reads keys (`a` opens BloomGO on
  the Android device connected to adb, with `adb reverse` on the loopback and never an emulator; `r`
  reloads; `c` clears; `?`; `q` or Ctrl-C) and puts the terminal back as it was; on a pipe, in CI or
  with `--no-interactive` it prints plain lines. The poll may name its device and platform
  (`device=`, `platform=`), kept in memory only. The bundle's manifest revision now follows the
  server's own, also after a failed build.
