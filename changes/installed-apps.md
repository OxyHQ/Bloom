---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `InstalledApps` in the standard library: `InstalledApps.isInstalled(android:ios:) -> Bool` says whether another app is on the
  device, for an app that hands a screen to its sibling when it is there. Android asks the package manager for the application id
  `android` (installed and enabled; Android 11+ answers only for a package `queries:` lists), iOS asks `canOpenURL` about the URL
  scheme `ios`, and the web is always false. The Kotlin is linked only into an app that names the module.
- `queries:` takes `.scheme("allo")` (`bloom.json`: `{ "scheme": "allo" }`): the iOS project lists the schemes in `Info.plist`'s
  `LSApplicationQueriesSchemes`, which `canOpenURL` needs, and Android ignores them. A scheme that is not lowercase letters,
  digits, `+`, `.` and `-` starting with a letter is B0811.
