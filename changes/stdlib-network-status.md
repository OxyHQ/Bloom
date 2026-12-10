---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `NetworkStatus` (`AppLifecycle.bloom`): the device's network now, `kind` (`.wifi`, `.cellular`, `.ethernet`, `.offline`, `.unknown`), `isMetered` and `onChange(_:)`. The web reads the Network Information API where the browser has it (`navigator.connection`, its Save-Data) and is `.unknown` elsewhere; Android its default network (`ConnectivityManager`'s transport and `NET_CAPABILITY_NOT_METERED`). BloomUI's `BloomPreferences.autoplaysMedia` reads it, so "on Wi-Fi only" holds a video back on a cellular or metered network, as the kit's `useMediaAutoplay` does.
