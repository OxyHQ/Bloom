---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: changed
opt-in: '`App(splash:splashImage:splashImageWidth:)`, `"splashImageWidth"` in `bloom.json`'
---

- The Compose build's launch window (`bloom build android`, `bloom-native --android-project`) is the app's splash, as
  expo-splash-screen drew it: `splash:` (or the page of `colorPreset:` in each scheme) behind `splashImage:`, centred and drawn
  `splashImageWidth:` dp wide (new, by default 100). Before Android 12 it is the window of the activity's launch theme
  (`BloomLaunch`); on 12 and later it is the system's splash (`windowSplashScreenBackground`, and the image as
  `windowSplashScreenAnimatedIcon`). Before, the build ignored all three and launched on a plain white window.
