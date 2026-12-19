# iOS status (paused 2026-12-11)

The owner paused iOS app work. This is where it stands and what comes next; the mappings themselves are [ADR 0016](adr/0016-swiftui-mappings.md).

## Done

- **Gemies** builds and launches on iOS; its `ios-apps.yml` step is required. Its signed-out welcome matches the web side by side
  (theme page colour, packed images, start-aligned title, bare tab bar, tabs built on first visit).
- **Mention** builds and launches locally (the common length type unblocked `ProfileSkeleton`); its CI step only reports.
- **One length type** (token, percentage or points) in the Swift emitter and runtime, so `Space`/`Length` values like `"55%"`
  behave as on Android and the web (goldens: `compiler/crates/native/tests/golden-swift/lengths.*`).
- **The account and query layers in Swift** (2026-12-13), so the apps' stores compile on iOS: `AccountScope`, `AccountScoped`,
  `accountStore`, `AccountLeft`, `HTTPClient.scoped()` and BloomUI's `PerAccount` (#1929); `QueryCache` and `Mutation` with
  `optimistic:`, `reconcile:` and `rollback:` (#1946); a public async function that is the main actor's is written `@MainActor`
  (#1953) and an `Int` handed to a `Double` parameter is converted, as the language widens it (#1962; both in
  [ADR 0016](adr/0016-swiftui-mappings.md)). See [Bloom stores](bloom-data-stores.mdx).
- **Local models' calls in Swift** (2026-12-17): `HTTPClient.streamBytes` and `HTTPClient.reachable` over URLSession, and Socket.IO's
  binary attachments (`emit(…, attachments:)`, `onBinary`, `binaryAck:`, `socketIOPlaceholder`, `engineIOBinaryFrame`), as #2176 gave
  the web and Android; HTTPTests and StdParityTests check them.
- **HTML** (2026-12-17): `sanitizeHTML` and the rest of HTML.bloom's reading and cleaning are HTML.bloom itself, compiled by the Swift
  backend into the runtime (`HTML.generated.swift`, held by `compiler/crates/native/tests/swift_std_html.rs`), and BloomUI's
  `HTMLContent` draws a `SafeHTML` in a `WKWebView` (the page's JavaScript off, a content rule list blocking every load but the routed
  pictures, links opened outside).
- **ActivityHeatmap** (2026-12-19): BloomUI's `ActivityHeatmap` and the standard library's `ActivityHeatmapDay` (Bloom's
  `ActivityHeatmap.swift`, its grid held to the DOM's and Android's vectors by ActivityHeatmapTests); the Swift backend makes an
  app's own days into `ActivityHeatmapDay`s (golden `activity_heatmap`).
- **Video keepAlive** (a docked video plays on, as Android's and the web's) and the **back swipe** answering `present()`,
  `canDismiss()` and `.onBack` (`BackGesture.swift`, `Present.swift`), with Swift tests.

## Next

1. **Lengths:** check that Kotlin and the DOM read the same contract in every modifier that takes a length, and add a test per
   runtime where one is missing.
2. **Mention:** run its screens side by side with the web (Home, profile, post, watch, clips, settings) and fix layout gaps in
   Bloom; then make its CI step required again (drop `continue-on-error` and `BLOOM_IOS_REPORT`).
3. **Visual comparisons:** screens behind a route need a tap: `xcrun simctl openurl` of a custom scheme now asks "Open in …?",
   which only a tap answers. Pending on Gemies: the heading's weight (the web draws it heavier), the ambient field (strong on iOS,
   faint on the web), the tab bar's tints, the menu button's ring.
4. **keepAlive and the back swipe:** try both in a running app (the dock's video, the swipe and the sheet's drag); the `sheets:`
   routes use the system's sheet, not Bloom's.
5. **LiveAudio** needs LiveKit on iOS (listed, not started).
   **AudioStream** (2026-12-17): `AVAudioEngine` with the input's voice processing under `playAndRecord`/`voiceChat`, an input tap
   cut into frames at the stream's rate, an `AVAudioSourceNode` pulling from the jitter buffer (`AudioStreamBuffers.swift`, Android's
   `PcmStream.kt` rules, AudioStreamTests reading its conformance cases), interruptions as `interrupted`, route changes as
   `activeRoute`, and `AudioSession` leaving the category alone while a stream holds it. Still to measure on a device: the echo
   cancellation's quality and the latency `interrupt()` takes off.
6. **Nested presses:** a view with both `.onPress` and `.onLongPress` lays a UIKit view over its content (`BloomTouchPress` in
   `Modifiers.swift`, the overlay in `BloomPressTarget.interactiveLabel`), and it takes every touch on the buttons inside: a button,
   a ⋯ menu or a Follow in such a row runs the row's press instead of its own. The web and Android give the press to the innermost control (Bloom's
   `inner-press.ts`, Compose's own consumption). Make the tap and the hold leave a touch that lands on a control in the content to
   that control, and test it with a button inside such a row.
7. **Maps** (`TODO(ios-map)`): `MapView` (`Map.bloom`, [maps](maps.mdx)) has no Swift yet: an app that draws one does not build for iOS.
   It needs MapLibre Native for iOS (`MLNMapView` in a `UIViewRepresentable`), the camera's reports with their source (a gesture's
   `regionDidChange` with `animated` and the gesture recognisers, the app's own moves marked), and the markers' anchors placed from
   `convert(_:toPointTo:)` as the web and Android place them. Built and measured on a Mac with a device.

## How to build

`bloom build ios --generate` in the app, then `xcodebuild` of `.bloom/native/ios/<Name>.xcodeproj` for the simulator
(`scripts/ios-smoke.sh` does both and launches it). The apps' layout is the owner's checkout, as `ios-apps.yml` builds it.
