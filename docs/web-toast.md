# `toast(…)` on the web (DOM runtime)

A toast is an event, not a view: `toast("Saved")` from a press, an effect or a function. On Android the runtime's toaster draws it (`ui/Toast.kt`); on the DOM build the runtime draws it with the same call and the same rules (`runtime/web/src/toast.ts`). Before this, a `.bloom` page that called `toast` did not build for the DOM at all (it imported the language's React entry).

## The call (one spelling for both platforms)

```swift
Button("Save") { toast("Saved") }
Button("Fail") { toast.error("Couldn't save", description: "Try again later") }
Button("Upload") { toast.loading("Uploading…", id: "upload") }
Button("Done") { toast.success("Uploaded", id: "upload") }          // replaces the loading toast in place
Button("Remove") { toast("Removed", action: "Undo", onAction: { undo() }) }
Button("Clear") { toast.dismiss() }                                   // toast.dismiss("upload") takes one
```

| Option | Meaning | Default |
| --- | --- | --- |
| `type:` | `"success"`, `"error"`, `"warning"`, `"info"`, `"loading"`; anything else is a plain toast. The members `toast.success(…)` etc. set it | none |
| `description:` | a second line | none |
| `duration:` | ms the toast stays | 3000; none for `loading` |
| `id:` | a toast with the id of one on screen replaces it (same place, its time starts again) | a counter |
| `dismissible:` | `false`: no close button, swipe or Escape (the duration and `toast.dismiss` still take it) | `true` |
| `action:` and `onAction:` | a button on the toast; it runs `onAction` and the toast goes | none |
| `toast.dismiss(id)` / `toast.dismiss()` | take one, or every, toast away | |

`action:`, `onAction:` and `toast.dismiss` are new in this change on both platforms (Kotlin: `BloomToast.action`, `toast.dismiss`; React: Bloom's own `toast` already had `dismiss`). A `.bloom` file written once builds for Android and the DOM (`crates/native/tests/golden/toast_actions.bloom` is the Kotlin golden, `crates/lang/tests/dom_toast.rs` holds the same calls on the DOM).

## What the DOM draws

- **One region**, made by the first call (`<section class="bl-toast-region" aria-label="Notifications" aria-live="polite">`, the last child of the body). A page that never calls `toast` has no region, no code (the whole file is tree-shaken out of the bundle) and no rule (the stylesheet part is `/*needs:bl-toast*/`).
- **Stack** (Kotlin's, `BloomToastStack`): the newest toast in front at the bottom; two more behind it, each 8px higher and a little narrower (scale 0.96 and 0.92), at the front toast's height with their content hidden. All toasts sit in one CSS grid cell, so a toast behind is the front one's height with no script measuring it. Only the last three are drawn; the older ones wait hidden, with no timer, and come forward as the ones in front go.
- **Card**: radius 16, 1px outline (`--input`), `--card` fill, Kotlin's two-layer shadow; a 28px status disc with the glyph (the spinner for `loading`); title in body-medium and description in body-regular; up to 432px wide with 16px at each side, at the end edge.
- **Time**: each drawn toast has its own timer. Hovering or focusing the stack stops them all and leaving gives back what was left (the web's addition; Kotlin has no pointer).
- **Dismissal**: the close button, Escape while focus is in the stack, a touch swipe to the left past a third of the card, the action, `toast.dismiss`. A toast closed by Escape inside a modal closes the toast, not the modal.
- **Assistive technology**: an `error` toast is `role="alert"`, the others `role="status"`, inside the polite live region. A toast behind the front one is `aria-hidden` and `inert`. The close button is named from the runtime's own words (`TEXT_FIELD_WORDS.close`, the catalog the other English words of the runtime wait on).
- **Motion**: the toast rises from 50px below over 300ms and goes back over 200ms (CSS keyframes, `translate` and `opacity`); with `prefers-reduced-motion` there is none and the toast is removed at once.
- **Place**: fixed to the bottom edge, above the safe area (`max(env(safe-area-inset-bottom), 8px)` plus 8px). Where the browser has CSS anchor positioning (Chrome 125+, Safari 26) it sits 8px above the tab bar or the composer that is on the page, however tall that is (`anchor-name` on `.bl-composer`, `.bl-focus-composer-surface` and the tab bar; no script measures it); elsewhere it sits above the safe area alone and, being above every surface, covers the composer instead of hiding behind it.
- **Above every surface**, a modal's too (`z-index: 7000`, over the overlay ranks): the overlay that makes the rest of the page `inert` leaves `[data-bl-toast-region]` alone, so a toast over a dialog can be read and closed.

## Hosts: `.toastHost()`

A toast is raised anywhere (a press, an effect after an `await`) and drawn by the nearest **host**. A view declares it hosts the toasts
with `.toastHost()`: a thread on the screen that holds its composer, a sheet on its content.

```swift
lines()
  .bottomToolbar(composer, { placement: "overlay", keyboard: "follow", tabs: true })
  .toastHost()                        // a vote's "Thanks for your feedback!" stands above the composer

.sheet(open, { details().toastHost() })   // a toast raised while the sheet is up is drawn in it
```

- **Which host.** Of the hosts whose screen is in front (one covered by a push, a tab out of sight or one behind a modal is not), the one
  that came in front last draws: a thread over the app's root, a sheet over the screen under it. With none, the app's root draws, as
  before (the fixed region above; Android's `BloomToastStack` over `App`, iOS's `bloomToastHost()` over the app). One stack: exactly one
  host or the root draws at a time (the old kit's single outlet), so a toast is never drawn twice, and a toast on screen moves to the host
  that comes in front.
- **Where.** The host lays the stack out in its own flow, never at an offset a screen writes: its foot 16 above the host's bottom toolbar
  (the bar holds the safe area already; the old kit's `windowEdgeGap(0, 8)` over the bottom edge's claim), so it rides the composer, the
  keyboard under it and the tabs under that; with no bar, `max(inset + 8, 16)` above the host's foot (no inset in a sheet, which sits
  above the system's bars). The web puts it in a box of no height at the start of the bar (`.bl-toast-slot`, the stack hanging up from
  it, taking no room), or sticky at the host's foot; Android places it in `BloomToastHost`'s layout above the room the screen's chrome
  claims for its bar (`ToastPlacement.kt`); SwiftUI draws it over the screen's bottom toolbar (`.bloomHostsToasts()`), else over the
  host's foot.
- Declared on the screen with the bar or inside it (`.toastHost().bottomToolbar(…)`), it is that bar's. An app that declares no host sees
  what it saw before.

## What differs from Kotlin, on purpose

| | Android | Web |
| --- | --- | --- |
| Close button | none (swipe) | yes, unless `dismissible: false` |
| Swipe | any pointer drags left | touch only (a mouse has the button) |
| Timers pause | no | on hover and focus |
| Status disc colour | `*Subtle` palette roles | `color-mix` of the status colour at 14% (the web theme has no subtle roles) |
| Under the keyboard | `windowInsetsPadding` | not lifted above the on-screen keyboard (`position: fixed` is the layout viewport) |

## Tests

- `runtime/web/src/__tests__/toast.test.ts` (jsdom): region, roles, replacement, timers and pause, stack order, dismissal, the action, the stylesheet as a golden.
- `runtime/web/src/__tests__/toast-host.test.ts` (jsdom): the host in front drawn last draws, in its bar or at its foot, the one under it again once it goes, none behind a modal or out of front, one region.
- `crates/native/tests/toast_host.rs`: `.toastHost()` is `BloomToastHost` around the screen's chrome on Kotlin and `.bloomHostsToasts()` on SwiftUI; `crates/native/scripts/toast-placement-conformance.sh` holds Android's placement to the old kit's geometry.
- `crates/bloomc/scripts/toast-chrome.mjs` (Chrome, not part of `cargo test`): the real stack heights, the 8px steps, the place above the composer, over a modal, Escape, reduced motion, dark, and that a page with no `toast` carries none of it.
- `crates/lang/tests/dom_toast.rs`: the DOM emits the runtime's `$toast` and React the language's `toast`. `crates/native/tests/golden/toast_actions.kt`: the Kotlin of the same calls.
