---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `app.tv.routes` ([TV](docs/tv.mdx) §1): the routes the TV bundle carries, as their files' places in `app/` (`"watch/**"`). The
  toolchain writes the TV's `RouteScreen` (`RouteScreen.tv.bloom`), which draws only those, and the TV build leaves out every other route
  file, the layouts of folders with none of them, and the modules only they import. The `Route` enum stays the app's.
- `.playerActions([VideoAction(label:icon:)])` and `.onPlayerAction { index in … }`: an app's actions as buttons beside play in a video's
  control bar (Android, the web; kept on iOS), one press of right from play on a TV (Mention's Replies and channel).
