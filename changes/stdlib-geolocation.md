---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Geolocation.current(highAccuracy:timeout:) async throws -> GeoPosition` in the standard library: where the device is now, once (its latitude, longitude and accuracy in metres), after asking for the location permission when the person can still be asked, throwing `GeolocationError.denied`, `.unavailable` or `.timeout`. The web's `navigator.geolocation`, Android's `LocationManager` (no Play services; an app that uses it declares ACCESS_COARSE_LOCATION and ACCESS_FINE_LOCATION and registers the activity's permission request), and CoreLocation's Swift for the iOS lane (`Native/BloomGeolocation/ios`).
