---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `permissions: [.approximateLocation]` (`"approximateLocation"` in `bloom.json`): the approximate location alone. An Android
  app that reads `Geolocation` declares only `ACCESS_COARSE_LOCATION` (and asks only for what its manifest declares); an iOS app
  gets `NSLocationDefaultAccuracyReduced`, and every iOS app that reads the location now gets its
  `NSLocationWhenInUseUsageDescription`. `.location` stays the precise and the approximate one; asked with both, `.location` wins.
