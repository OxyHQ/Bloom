# Visual parity cases

One directory per case, holding:

- `case.json`
  - `name`: the directory's name, and the deep link (`parity://<name>`).
  - `widths`: viewport widths in dp (default `[390]`); `height` (default 844).
  - `scheme`: `light` (default) or `dark`: the web's colour scheme, and the scope the Android app's root is drawn in (its toolbar and
    bottom bar too); `preset` is a colour preset (`gemies`) the root is drawn in. Cases that agree share one app.
  - `web`: `{ url, wait?, steps }`. `url` may hold `{storybook}`. Steps: `{ click: { role, name } }` or
    `{ click: { selector } }`, `{ wait: ms }`, `{ shot: "name", after?: ms }` (`after` counts from the last click).
  - or `web`: `{ dom: true, wait?, steps }`: the same `.bloom` built for the web (`bloom build web --renderer dom`, in an app the
    cases of one group share), served from the loopback and opened at the case's path, so the two sides are one source.
  - or `web`: `{ image, scale?, shot? }` (or `images: { shot: file, … }` for several shots): a screenshot to be the reference instead of a page (a session's own,
    with its fixtures: `/Users/nate/Documents/Codex/2026-12-03/v/outputs/` holds the design's), taken at `scale` pixels
    a dp (default 2), resampled to the Android capture's size; its one shot is `shot` (default `rest`).
  - `native`: `{ wait?, grant?, steps }` (`grant`: Android permissions the person has already given, `adb shell pm grant`). Steps: `{ tap: [x, y] }` in dp (inside the viewport), `{ wait: ms }`,
    `{ swipe: [x1, y1, x2, y2, ms?] }` in dp, `{ shot: "name", after?: ms }`, `after` in the animation's own
    milliseconds (the harness slows the clock).
  - `regions`: `[{ name, x, y, w, h }]` in dp: each is compared alone as well as the whole frame.
- the `.bloom` file of the native view: it declares `public struct <Name>Case: View` (the case's name in
  PascalCase), and every `.bloom` of the directory is copied into the generated app.

`node parity.mjs --only <name>` runs one case; the report is in `--out` (default
`$TMPDIR/bloom-visual-parity`).
