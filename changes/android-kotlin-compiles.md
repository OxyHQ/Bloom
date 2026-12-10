---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a function that returns a `Length` (BloomSocial's `storyCardWidth` and `storyCardLead`: `"80%"`, `"1/2"`, `"44"`, `.full`) is Kotlin's `Any`, what `.frame` takes, not the runtime's `Length` object, so a percentage or a fraction returned from it compiles.
- Android: `Video(player:)` takes `.muted()`, `.loops()` and `.autoplay()` as `Video(url:)` does (the web always did): Mention's Watch page autoplays its player again, and a kept player (the media dock) plays on off screen.
- Android: `x.squareRoot()` of the standard library's computed property (`var squareRoot: Double`) reads it, as the web does (`.squareRoot` was a call of a `Double`, and BloomSocial's story canvas did not compile).
- Android: `Button(action: f) { Label("12", icon: .like) }`, `Label(_:icon:)` and `Toggle("Sync", isOn: $on)` (with `.description`) are drawn as BloomUI's lowering draws them on the web, a quiet button of the icon and the text, the icon beside the text, and a row of the title and the switch; the Demo example compiles on Android again.
