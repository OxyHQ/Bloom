# perf-pixel: frame times of the chrome on the real Pixel

The emulator renders in software: its frames (a median of 50 to 150 ms) say nothing about a phone's. `perf-pixel.sh` measures the same session as
`perf-chrome-device.mjs` (a long scroll, the keyboard rising on a composer that grows line by line, the keyboard going) on a real device with
`dumpsys gfxinfo`, for two builds of the same test app, `base` and `perf`, alternating them so that the phone's heat and background work fall on both.

**It drives somebody's phone** (taps, swipes and text for about 25 s per run). It refuses to start without `PIXEL_OK=yes`, which is set only when the
phone's owner has said yes for this session; the Pixel is `55151FDCH001L5`. Nothing here has been run on it.

## 1. Build the two apks under their own applicationId

The test app is `crates/native/tests/perf-chrome` (`Package.bloom`: `App(id: "so.bloom.perfchrome", ...)`). An apk with another `applicationId` installs next to the
owner's apps and never replaces or reads their data; `adb install -r` of the same id only replaces the test app itself. Build it once per runtime to compare:

```bash
# base: the runtime before the change (a bloom built from the commit before it); perf: the runtime with it (a bloom built from the branch)
BLOOM=/path/to/bloom-of-base  bloom build android --target native --generate   # in a copy of tests/perf-chrome
(cd .bloom/native/android && gradle --offline :app:assembleDebug)
cp .bloom/native/android/app/build/outputs/apk/debug/app-debug.apk base.apk
# ...the same with the other bloom, to perf.apk
```

`perf-chrome-device.mjs` builds one the same way; with `RUNS=0` it only builds and prints the apk's path.

To measure Gemies' own demo instead, build it with an id of its own (`App(id: "ai.gemies.app.perf", ...)` in a copy of its `Package.bloom`) and pass that id as `--pkg`:
the script refuses `ai.gemies.app`, `ai.gemies.app.dev` and `onl.alia.app`. The demo needs the routes the script opens (`parity://scroll`, `parity://list`; pass
`--routes` with the demo's own, any route whose screen has a scroll and a composer in its bottom toolbar).

## 2. Run

```bash
PIXEL_OK=yes ANDROID_SERIAL=55151FDCH001L5 ./perf-pixel.sh --base base.apk --perf perf.apk --pkg so.bloom.perfchrome --runs 5
```

Before it: the screen on and unlocked, `adb shell settings get global window_animation_scale` at 1 (the default), battery saver off, the phone not charging hot, and
nothing else in the foreground. The script wakes the screen and leaves the test app force-stopped. Afterwards: `adb uninstall so.bloom.perfchrome` removes the test app.

## 3. Read it

One row per build, route and phase: frames, janky frames, then the frame time in ms at the 50th, 90th, 95th and 99th percentile, each the median of the runs.
Under it the recompositions `RecomposeProbe` counted in the last run (`log.tag.BloomRecompose`, set by the script; absent builds count nothing). Compare `perf` to `base`
on the same row. A Pixel at 60 Hz has a 16.7 ms budget: p50 under it is smooth, and the janky count is what `gfxinfo` flags over its deadline. Raw rows
are kept in `$PERF_PIXEL_ROWS` (`/tmp/perf-pixel-rows.txt`).
