//! The standard library (ADR 0002, section 3): `.bloom` modules that ship with the
//! compiler, written over one small JS file of primitives (`runtime.ts`) that only they
//! see (their `extern module`).
//!
//! The sources live in `stdlib/Bloom/` and are embedded here. A package's files see
//! every `public` name of them without an import (`Bloom` is the implicit core): the
//! compiler writes them under `<package>/.bloom/std/Bloom/` (once per process, only when
//! they differ), and a file's uses import exactly the names it uses from there, as for
//! any module. A name the package declares itself shadows the standard library's.

use std::cell::RefCell;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

/// The module name the standard library's names come from (diagnostics, the reference).
pub const MODULE: &str = "Bloom";

/// The standard library's files: (file name, contents), in reference order.
pub const SOURCES: &[(&str, &str)] = &[
    ("Core.bloom", include_str!("../../../../stdlib/Bloom/Core.bloom")),
    ("Math.bloom", include_str!("../../../../stdlib/Bloom/Math.bloom")),
    ("Time.bloom", include_str!("../../../../stdlib/Bloom/Time.bloom")),
    ("Animation.bloom", include_str!("../../../../stdlib/Bloom/Animation.bloom")),
    ("URL.bloom", include_str!("../../../../stdlib/Bloom/URL.bloom")),
    ("JSON.bloom", include_str!("../../../../stdlib/Bloom/JSON.bloom")),
    ("HTTP.bloom", include_str!("../../../../stdlib/Bloom/HTTP.bloom")),
    ("Storage.bloom", include_str!("../../../../stdlib/Bloom/Storage.bloom")),
    ("Bundle.bloom", include_str!("../../../../stdlib/Bloom/Bundle.bloom")),
    ("Viewport.bloom", include_str!("../../../../stdlib/Bloom/Viewport.bloom")),
    ("ColorPresets.bloom", include_str!("../../../../stdlib/Bloom/ColorPresets.bloom")),
    // The paint an agent avatar is drawn in (`avatarAccountPaint`, `avatarSkinColor`): `AgentAvatar`'s own, on every platform.
    ("AvatarPaint.bloom", include_str!("../../../../stdlib/Bloom/AvatarPaint.bloom")),
    ("Appearance.bloom", include_str!("../../../../stdlib/Bloom/Appearance.bloom")),
    ("Pasteboard.bloom", include_str!("../../../../stdlib/Bloom/Pasteboard.bloom")),
    ("SecureRandom.bloom", include_str!("../../../../stdlib/Bloom/SecureRandom.bloom")),
    // Bytes kept secret on the device, async, never readable at rest (`SecretVault`): IndexedDB under a non-extractable
    // `CryptoKey` on the web, the Keystore on Android, the Keychain on iOS.
    ("SecretVault.bloom", include_str!("../../../../stdlib/Bloom/SecretVault.bloom")),
    // A key the platform's key store holds and never lets out (`IsolatedKey`): a non-extractable `CryptoKey` in IndexedDB on
    // the web (a worker's module seals with it there), the Keystore on Android, the Keychain on iOS.
    ("IsolatedKey.bloom", include_str!("../../../../stdlib/Bloom/IsolatedKey.bloom")),
    // Push notifications (`Notifications`): the device's token, each new one, a tapped notification's data, the icon's badge.
    ("Notifications.bloom", include_str!("../../../../stdlib/Bloom/Notifications.bloom")),
    // Ongoing in-app call controls in Android's notification shade. No push token or external service.
    ("CallNotification.bloom", include_str!("../../../../stdlib/Bloom/CallNotification.bloom")),
    // Whether another app is on this device (`InstalledApps`): the package manager on Android, `canOpenURL` on iOS, never on the web.
    ("InstalledApps.bloom", include_str!("../../../../stdlib/Bloom/InstalledApps.bloom")),
    // What the app runs on (`Device.current`): the platform, the operating system and its version, the model, the browser.
    ("Device.bloom", include_str!("../../../../stdlib/Bloom/Device.bloom")),
    // A short tap of the vibration motor (`Haptics.selection()`, `Haptics.impact(.medium)`).
    ("Haptics.bloom", include_str!("../../../../stdlib/Bloom/Haptics.bloom")),
    // A QR code's modules and the view that draws them, pure Bloom (`QRCode`, `QRCodeView`).
    ("QRCode.bloom", include_str!("../../../../stdlib/Bloom/QRCode.bloom")),
    // Exact integers of any size (`BigInt`): money in base units, over `bigint` and `BigInteger`.
    ("BigInt.bloom", include_str!("../../../../stdlib/Bloom/BigInt.bloom")),
    ("AppLifecycle.bloom", include_str!("../../../../stdlib/Bloom/AppLifecycle.bloom")),
    ("Browser.bloom", include_str!("../../../../stdlib/Bloom/Browser.bloom")),
    // A third party's page inside the app and its message line (`WebContent`, `WebContentChannel`).
    ("WebContent.bloom", include_str!("../../../../stdlib/Bloom/WebContent.bloom")),
    // HTML from a stranger read and made safe to draw (`sanitizeHTML`, `SafeHTML`), pure Bloom; `HTMLContent` draws it.
    ("HTML.bloom", include_str!("../../../../stdlib/Bloom/HTML.bloom")),
    // Formatted text a person writes, held as HTML (`RichTextField`, `RichTextController`); `rich-text.ts` draws it on the web.
    ("RichText.bloom", include_str!("../../../../stdlib/Bloom/RichText.bloom")),
    // `Pasteboard`'s native interface, which no module imports (`system-clipboard.ts` calls its
    // bridge), so a web build carries no TurboModule.
    ("PasteboardNative.bloom", include_str!("../../../../stdlib/Bloom/PasteboardNative.bloom")),
    ("Image.bloom", include_str!("../../../../stdlib/Bloom/Image.bloom")),
    // An image's source made of bytes in memory (`imageSource(bytes:mimeType:)`), Bloom over `SecureRandom`'s `base64Encoded`.
    ("ImageSource.bloom", include_str!("../../../../stdlib/Bloom/ImageSource.bloom")),
    ("Video.bloom", include_str!("../../../../stdlib/Bloom/Video.bloom")),
    // The app's one sound choice, kept on the device, that every `Video` reads (`AudioSession.shared`, ADR 0017).
    ("AudioSession.bloom", include_str!("../../../../stdlib/Bloom/AudioSession.bloom")),
    ("ScreensaverSettings.bloom", include_str!("../../../../stdlib/Bloom/ScreensaverSettings.bloom")),
    // `GalleryMedia`: a picture of the media viewer (`Gallery`).
    ("Gallery.bloom", include_str!("../../../../stdlib/Bloom/Gallery.bloom")),
    ("Illustration.bloom", include_str!("../../../../stdlib/Bloom/Illustration.bloom")),
    ("Splash.bloom", include_str!("../../../../stdlib/Bloom/Splash.bloom")),
    ("Island.bloom", include_str!("../../../../stdlib/Bloom/Island.bloom")),
    ("Concurrency.bloom", include_str!("../../../../stdlib/Bloom/Concurrency.bloom")),
    ("WebSocket.bloom", include_str!("../../../../stdlib/Bloom/WebSocket.bloom")),
    // A Socket.IO client over `WebSocket`, Bloom through and through (`SocketIOClient`).
    ("SocketIO.bloom", include_str!("../../../../stdlib/Bloom/SocketIO.bloom")),
    // The stores a live event lands in (`LiveCounters`, `LiveList`, `LivePresence`), Bloom through and through.
    ("Live.bloom", include_str!("../../../../stdlib/Bloom/Live.bloom")),
    ("Permissions.bloom", include_str!("../../../../stdlib/Bloom/Permissions.bloom")),
    ("Media.bloom", include_str!("../../../../stdlib/Bloom/Media.bloom")),
    ("Camera.bloom", include_str!("../../../../stdlib/Bloom/Camera.bloom")),
    ("Geography.bloom", include_str!("../../../../stdlib/Bloom/Geography.bloom")),
    ("Map.bloom", include_str!("../../../../stdlib/Bloom/Map.bloom")),
    ("Audio.bloom", include_str!("../../../../stdlib/Bloom/Audio.bloom")),
    // A view the app's bottom toolbar keeps above its island on every screen (`BottomAccessory`: a call minimised).
    ("BottomAccessory.bloom", include_str!("../../../../stdlib/Bloom/BottomAccessory.bloom")),
    // A short sound or one that loops (a ringtone), packed by the app or at an address (`SoundPlayer`).
    ("Sound.bloom", include_str!("../../../../stdlib/Bloom/Sound.bloom")),
    // The microphone and the speaker as live PCM16 streams, for a voice call over the app's own socket (`AudioStream`).
    ("AudioStream.bloom", include_str!("../../../../stdlib/Bloom/AudioStream.bloom")),
    // A live audio room over WebRTC on a LiveKit server (`LiveAudioRoom`).
    ("PeerMedia.bloom", include_str!("../../../../stdlib/Bloom/PeerMedia.bloom")),
    ("GroupMedia.bloom", include_str!("../../../../stdlib/Bloom/GroupMedia.bloom")),
    ("LiveAudio.bloom", include_str!("../../../../stdlib/Bloom/LiveAudio.bloom")),
    // Where the device is now, once (`Geolocation.current`).
    ("Geolocation.bloom", include_str!("../../../../stdlib/Bloom/Geolocation.bloom")),
    // The device's address book and calendars, read after the person allows it (`DeviceContacts.search`, `DeviceCalendar.events`).
    ("DeviceContacts.bloom", include_str!("../../../../stdlib/Bloom/DeviceContacts.bloom")),
    ("DeviceCalendar.bloom", include_str!("../../../../stdlib/Bloom/DeviceCalendar.bloom")),
    // An image cropped, scaled, turned or mirrored and written again (`ImageManipulator`).
    ("ImageManipulator.bloom", include_str!("../../../../stdlib/Bloom/ImageManipulator.bloom")),
    // A picture's few colours in a short string and the placeholder it draws (`BlurHash`), its pixels `ImageManipulator`'s reader's.
    ("BlurHash.bloom", include_str!("../../../../stdlib/Bloom/BlurHash.bloom")),
    // A view recorded and replayed as a picture, a colour filter, and pictures and videos made on the device (`MediaRender`).
    ("MediaRender.bloom", include_str!("../../../../stdlib/Bloom/MediaRender.bloom")),
    // Avatars that fly from one place on the screen to another (`AvatarFlights`, `AvatarAnchor`, `AvatarFlightLayer`).
    ("AvatarFlight.bloom", include_str!("../../../../stdlib/Bloom/AvatarFlight.bloom")),
    // Files dropped onto a view (`FileDrop`): the web's drag and drop.
    ("FileDrop.bloom", include_str!("../../../../stdlib/Bloom/FileDrop.bloom")),
    // A day of `ActivityHeatmap`, the graph's data and what `.onPressDay` is given (`ActivityHeatmapDay`).
    ("ActivityHeatmap.bloom", include_str!("../../../../stdlib/Bloom/ActivityHeatmap.bloom")),
    ("Regex.bloom", include_str!("../../../../stdlib/Bloom/Regex.bloom")),
    ("Validation.bloom", include_str!("../../../../stdlib/Bloom/Validation.bloom")),
    ("Logger.bloom", include_str!("../../../../stdlib/Bloom/Logger.bloom")),
    ("Localization.bloom", include_str!("../../../../stdlib/Bloom/Localization.bloom")),
    ("LocaleObservation.bloom", include_str!("../../../../stdlib/Bloom/LocaleObservation.bloom")),
    ("LocalizationHook.bloom", include_str!("../../../../stdlib/Bloom/LocalizationHook.bloom")),
    ("Navigation.bloom", include_str!("../../../../stdlib/Bloom/Navigation.bloom")),
    // The heights a `BottomSheet` rests at (`PresentationDetent`, `.presentationDetents`).
    ("Presentation.bloom", include_str!("../../../../stdlib/Bloom/Presentation.bloom")),
    ("Dialogs.bloom", include_str!("../../../../stdlib/Bloom/Dialogs.bloom")),
    ("Data.bloom", include_str!("../../../../stdlib/Bloom/Data.bloom")),
    // The account an app shows now and what belongs to it (`AccountScope`, `AccountScoped`, `PerAccount`, `HTTPClient.scoped()`).
    ("AccountScope.bloom", include_str!("../../../../stdlib/Bloom/AccountScope.bloom")),
    // `Keyed` and `PerAccount` own view lifetimes, apart from the view-free `AccountScope`.
    ("AccountViews.bloom", include_str!("../../../../stdlib/Bloom/AccountViews.bloom")),
    ("Documents.bloom", include_str!("../../../../stdlib/Bloom/Documents.bloom")),
    // `DocumentPicker`'s native interface, which no module imports (`document-picker.ts` calls
    // its bridge), so a web build carries no TurboModule.
    ("DocumentPickerNative.bloom", include_str!("../../../../stdlib/Bloom/DocumentPickerNative.bloom")),
    // Pure: no React, React Native or Expo (a library that draws no view runs on Node).
    ("runtime.ts", include_str!("../../../../stdlib/Bloom/runtime.ts")),
    // `WebSocket`'s connection: the platform's own `WebSocket`, no React (not `websocket.ts`: a case-blind file
    // system reads it as `WebSocket.ts`).
    ("socket-connection.ts", include_str!("../../../../stdlib/Bloom/socket-connection.ts")),
    // `Permissions`, `PhotoPicker` and `CameraPreview` on the web (the browser's own APIs; no React).
    ("permission-prompts.ts", include_str!("../../../../stdlib/Bloom/permission-prompts.ts")),
    ("photo-picker.ts", include_str!("../../../../stdlib/Bloom/photo-picker.ts")),
    // `VideoProbe` on the web: a detached `<video>` reading only the file's metadata (no React).
    ("video-probe.ts", include_str!("../../../../stdlib/Bloom/video-probe.ts")),
    ("camera-surface.ts", include_str!("../../../../stdlib/Bloom/camera-surface.ts")),
    ("map-view.ts", include_str!("../../../../stdlib/Bloom/map-view.ts")),
    // `AudioRecorder` on the web: `getUserMedia`, `MediaRecorder` and an analyser for the level (no React).
    ("audio-recorder.ts", include_str!("../../../../stdlib/Bloom/audio-recorder.ts")),
    // `BottomAccessory` on the web: the DOM runtime's bottom bars draw it (`bottom-accessory.ts`).
    ("bottom-accessory.ts", include_str!("../../../../stdlib/Bloom/bottom-accessory.ts")),
    // `SoundPlayer` on the web: an `<audio>` element the page never shows (`sound-player.ts`).
    ("sound-player.ts", include_str!("../../../../stdlib/Bloom/sound-player.ts")),
    // `AudioStream` on the web: the DOM runtime's stream, a capture and a playback AudioWorklet in one context (no React).
    ("audio-stream.ts", include_str!("../../../../stdlib/Bloom/audio-stream.ts")),
    // `LiveAudioRoom` on the web: the DOM runtime's room, which loads livekit-client when a room is joined (not `live-audio.ts`,
    // which a case-blind file system reads as `LiveAudio.ts`).
    ("peer-session.ts", include_str!("../../../../stdlib/Bloom/peer-session.ts")),
    ("group-session.ts", include_str!("../../../../stdlib/Bloom/group-session.ts")),
    ("live-audio-room.ts", include_str!("../../../../stdlib/Bloom/live-audio-room.ts")),
    // `Geolocation` on the web: `navigator.geolocation` (not `geolocation.ts`: a case-blind file system reads it as
    // `Geolocation.ts`).
    ("device-location.ts", include_str!("../../../../stdlib/Bloom/device-location.ts")),
    // `DeviceContacts` and `DeviceCalendar` on the web: `unavailable` (a page reads neither).
    ("device-contacts.ts", include_str!("../../../../stdlib/Bloom/device-contacts.ts")),
    ("device-calendar.ts", include_str!("../../../../stdlib/Bloom/device-calendar.ts")),
    // `ImageManipulator` on the web: `createImageBitmap` and a canvas (`OffscreenCanvas` or `<canvas>`), no React.
    ("image-manipulator.ts", include_str!("../../../../stdlib/Bloom/image-manipulator.ts")),
    // `MediaRender` on the web: `SnapshotView` drawn as it is, `Filtered` through an SVG `feColorMatrix`, no file made.
    ("media-render.ts", include_str!("../../../../stdlib/Bloom/media-render.ts")),
    ("avatar-flight.ts", include_str!("../../../../stdlib/Bloom/avatar-flight.ts")),
    // `FileDrop` on the web: a drag of files over the content and their drop.
    ("file-drop.ts", include_str!("../../../../stdlib/Bloom/file-drop.ts")),
    // A view's read of the preferred locale and the stores, each its own file, imported by the one
    // standard library file that needs it.
    ("locale-hook.ts", include_str!("../../../../stdlib/Bloom/locale-hook.ts")),
    // Who hears the preferred locale change (`runtime.ts`'s `localize` and `preferredLocale` read it): no one where nothing
    // draws, the DOM runtime's signal on the web (a web bundler reads `locale-signal.web.ts` as `locale-signal.ts`).
    ("locale-signal.ts", include_str!("../../../../stdlib/Bloom/locale-signal.ts")),
    ("locale-signal.web.ts", include_str!("../../../../stdlib/Bloom/locale-signal.web.ts")),
    ("stores.ts", include_str!("../../../../stdlib/Bloom/stores.ts")),
    // `SecureRandom`'s generator, `crypto.getRandomValues` (no React).
    ("secure-random.ts", include_str!("../../../../stdlib/Bloom/secure-random.ts")),
    // `SecretVault`'s store: IndexedDB and WebCrypto (memory where there is no IndexedDB, as in `bloom test`), no React.
    ("secret-vault.ts", include_str!("../../../../stdlib/Bloom/secret-vault.ts")),
    // `IsolatedKey`'s store: non-extractable `CryptoKey`s in IndexedDB (memory where there is none, as in `bloom test`), no React.
    ("isolated-key.ts", include_str!("../../../../stdlib/Bloom/isolated-key.ts")),
    // `Notifications` on the web: no push yet, the Badging API for the icon's number.
    ("push-notifications.ts", include_str!("../../../../stdlib/Bloom/push-notifications.ts")),
    // Its local notifications on the web: one due now through the Notifications API; the web schedules none for later.
    ("local-notifications.ts", include_str!("../../../../stdlib/Bloom/local-notifications.ts")),
    ("call-notification.ts", include_str!("../../../../stdlib/Bloom/call-notification.ts")),
    // `InstalledApps` on the web: no other app is visible to a page.
    ("installed-apps.ts", include_str!("../../../../stdlib/Bloom/installed-apps.ts")),
    // `Device.current` on the web: Client Hints, else the user agent string, read here alone.
    ("device-identity.ts", include_str!("../../../../stdlib/Bloom/device-identity.ts")),
    // `Haptics`' effects on the web, `navigator.vibrate` where the browser has it.
    ("haptic-feedback.ts", include_str!("../../../../stdlib/Bloom/haptic-feedback.ts")),
    // `AppLifecycle`'s page visibility, and `Browser`'s `window.open` and popup messages (no React).
    ("app-lifecycle.ts", include_str!("../../../../stdlib/Bloom/app-lifecycle.ts")),
    ("browser-window.ts", include_str!("../../../../stdlib/Bloom/browser-window.ts")),
    // `WebContent` on the web: a sandboxed `<iframe>` and its origin-checked `postMessage` line (no React).
    ("web-content.ts", include_str!("../../../../stdlib/Bloom/web-content.ts")),
    // `HTMLContent` on the web: a sanitised document built node by node in a shadow root (no markup parsed, no React).
    ("html-content.ts", include_str!("../../../../stdlib/Bloom/html-content.ts")),
    // `RichTextField` on the web: a `contenteditable` element whose markup is the binding's value (no React).
    ("rich-text.ts", include_str!("../../../../stdlib/Bloom/rich-text.ts")),
    // `BigInt`'s arithmetic and formatting, the platform's `bigint` (not `bigint.ts`: a case-blind file system reads it as
    // `BigInt.ts`).
    ("big-integer.ts", include_str!("../../../../stdlib/Bloom/big-integer.ts")),
    // Its native store modules: none on the web (the stores keep their values in `localStorage`), and Android's are the Kotlin runtime's.
    ("native-storage.ts", include_str!("../../../../stdlib/Bloom/native-storage.ts")),
    // The pasteboard's (not `pasteboard.ts`, which a case-blind file system reads as
    // `Pasteboard.ts`): Bloom's `BloomPasteboard` (or the app's, during a port), `navigator.clipboard`
    // on the web.
    ("system-clipboard.ts", include_str!("../../../../stdlib/Bloom/system-clipboard.ts")),
    ("system-clipboard.web.ts", include_str!("../../../../stdlib/Bloom/system-clipboard.web.ts")),
    ("routing.ts", include_str!("../../../../stdlib/Bloom/routing.ts")),
    // `ColorPresets.bloom`'s: the paint engine's preset lists, from the runtime (`@oxy.so/bloom-language/dom`, its embedded copy).
    ("colors.ts", include_str!("../../../../stdlib/Bloom/colors.ts")),
    // `AvatarPaint.bloom`'s: the avatar runtime's paint (`@oxy.so/bloom-language/dom`).
    ("avatar-paint.ts", include_str!("../../../../stdlib/Bloom/avatar-paint.ts")),
    // Dialogs.bloom's: a card over a dimmed page, no React.
    ("system-dialogs.ts", include_str!("../../../../stdlib/Bloom/system-dialogs.ts")),
    ("players.ts", include_str!("../../../../stdlib/Bloom/players.ts")),
    // `AudioSession` on the web: the DOM runtime's session, from the video pool's entry (not `audio.ts`, which a case-blind file system
    // could read as `Audio.ts`).
    ("audio-session.ts", include_str!("../../../../stdlib/Bloom/audio-session.ts")),
    ("screensaver-settings.ts", include_str!("../../../../stdlib/Bloom/screensaver-settings.ts")),
    // `Illustration.bloom`'s drawing: an inline `<svg>` painted with the theme's variables, no React, imported only by the module
    // of an illustration a view draws (not `illustration.ts`, which a case-blind file system reads as `Illustration.ts`).
    ("illustration-canvas.ts", include_str!("../../../../stdlib/Bloom/illustration-canvas.ts")),
    ("models.ts", include_str!("../../../../stdlib/Bloom/models.ts")),
    // Its data layer (`models.ts`'s): records by key, lists, sources, optimistic actions, realtime and
    // keyed queries, plain TypeScript with no renderer (Android's is the Kotlin runtime's).
    ("data/action.ts", include_str!("../../../../stdlib/Bloom/data/action.ts")),
    ("data/definition.ts", include_str!("../../../../stdlib/Bloom/data/definition.ts")),
    ("data/entity.ts", include_str!("../../../../stdlib/Bloom/data/entity.ts")),
    ("data/environment.ts", include_str!("../../../../stdlib/Bloom/data/environment.ts")),
    ("data/persist.ts", include_str!("../../../../stdlib/Bloom/data/persist.ts")),
    ("data/query-client.ts", include_str!("../../../../stdlib/Bloom/data/query-client.ts")),
    ("data/query-observer.ts", include_str!("../../../../stdlib/Bloom/data/query-observer.ts")),
    ("data/query.ts", include_str!("../../../../stdlib/Bloom/data/query.ts")),
    ("data/realtime.ts", include_str!("../../../../stdlib/Bloom/data/realtime.ts")),
    ("data/root.ts", include_str!("../../../../stdlib/Bloom/data/root.ts")),
    ("data/share.ts", include_str!("../../../../stdlib/Bloom/data/share.ts")),
    ("data/source.ts", include_str!("../../../../stdlib/Bloom/data/source.ts")),
    ("data/store.ts", include_str!("../../../../stdlib/Bloom/data/store.ts")),
    // The document picker: Bloom's native module, or the app's installed one during a port;
    // a hidden file input on the web (not `documents.ts`: a case-blind file system reads it as
    // `Documents.ts`).
    ("document-picker.ts", include_str!("../../../../stdlib/Bloom/document-picker.ts")),
    ("document-picker.web.ts", include_str!("../../../../stdlib/Bloom/document-picker.web.ts")),
    // `FileDigest`'s incremental SHA-256 over a file's slices (no React; Android's is the Kotlin runtime's `MessageDigest`).
    ("file-digest.ts", include_str!("../../../../stdlib/Bloom/file-digest.ts")),
    // `FileBytes` and `FileWriter`: a file's bytes a slice at a time, a fetch into a `blob:` URL, a file written a slice at a time
    // (Blob and `fetch`, no React; Android's are the Kotlin runtime's).
    ("file-bytes.ts", include_str!("../../../../stdlib/Bloom/file-bytes.ts")),
    // The language's string helpers, from its `/text` (the strings and their break table, nothing
    // of the UI): one copy per app, which `runtime.ts` reads as `./text`.
    (
        "text.ts",
        "// The language's string helpers (`@oxy.so/bloom-language/text`): one copy per app.\nexport * from '@oxy.so/bloom-language/text';\n",
    ),
];

/// The language's string helpers as written (`@oxy.so/bloom-language/text`, the strings and
/// their break table): what `bloomc build --lib` compiles into a library, which then needs no
/// `@oxy.so/bloom-language` installed. A library runs on Node, so its grapheme rules are the
/// static ones (`grapheme-rules.ts`), not the web's chunk (`grapheme-rules.web.ts`).
pub const LANGUAGE_TEXT: &[(&str, &str)] = &[
    ("text.ts", include_str!("../../../../runtime/web/text/text.ts")),
    ("grapheme-rules.ts", include_str!("../../../../runtime/web/text/grapheme-rules.ts")),
    ("uax29.ts", include_str!("../../../../runtime/web/text/uax29.ts")),
    (
        "generated/graphemes.generated.ts",
        include_str!("../../../../runtime/web/text/generated/graphemes.generated.ts"),
    ),
    // Whether a text is only emoji (`String.onlyEmojiCount`), and the emoji table it reads.
    ("emoji.ts", include_str!("../../../../runtime/web/text/emoji.ts")),
    (
        "generated/emoji.generated.ts",
        include_str!("../../../../runtime/web/text/generated/emoji.generated.ts"),
    ),
];

/// `@Observable`'s store as a library compiles it in (`bloomc build --lib`,
/// [`crate::LIBRARY_OBSERVABLE`]): the React-free class both renderers export, which imports
/// nothing. Views observe a model through its `$subscribe`/`$version`, so a library's copy is
/// observed as the app's own is.
pub const LANGUAGE_OBSERVABLE: (&str, &str) =
    ("observable.ts", include_str!("../../../../runtime/web/src/observable.ts"));

/// The standard library's own manifest: its module and its native modules (`.native`).
pub const MANIFEST: &str = include_str!("../../../../stdlib/Package.bloom");

/// The native modules' implementations, by path under the standard library's directory.
pub const NATIVE_SOURCES: &[(&str, &str)] = &[
    (
        "Native/BloomStorage/android/so/oxy/bloom/storage/Databases.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomStorage/android/so/oxy/bloom/storage/Databases.kt"
        ),
    ),
    (
        "Native/BloomStorage/android/so/oxy/bloom/storage/BloomStorageModule.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomStorage/android/so/oxy/bloom/storage/BloomStorageModule.kt"
        ),
    ),
    (
        "Native/BloomStorage/android/so/oxy/bloom/storage/BloomStoragePackage.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomStorage/android/so/oxy/bloom/storage/BloomStoragePackage.kt"
        ),
    ),
    (
        "Native/BloomStorage/android/so/oxy/bloom/storage/Stores.kt",
        include_str!("../../../../stdlib/Bloom/Native/BloomStorage/android/so/oxy/bloom/storage/Stores.kt"),
    ),
    (
        "Native/BloomImage/android/so/oxy/bloom/image/BloomImageModule.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomImage/android/so/oxy/bloom/image/BloomImageModule.kt"
        ),
    ),
    (
        "Native/BloomImage/android/so/oxy/bloom/image/BloomImagePackage.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomImage/android/so/oxy/bloom/image/BloomImagePackage.kt"
        ),
    ),
    (
        "Native/BloomImage/android/so/oxy/bloom/image/BloomImageView.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomImage/android/so/oxy/bloom/image/BloomImageView.kt"
        ),
    ),
    (
        "Native/BloomImage/android/so/oxy/bloom/image/BloomImageViewManager.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomImage/android/so/oxy/bloom/image/BloomImageViewManager.kt"
        ),
    ),
    (
        "Native/BloomImage/android/so/oxy/bloom/image/Pipeline.kt",
        include_str!("../../../../stdlib/Bloom/Native/BloomImage/android/so/oxy/bloom/image/Pipeline.kt"),
    ),
    (
        "Native/BloomVideo/android/dependencies.gradle",
        include_str!("../../../../stdlib/Bloom/Native/BloomVideo/android/dependencies.gradle"),
    ),
    (
        "Native/BloomVideo/android/so/oxy/bloom/video/BloomVideoModule.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomVideo/android/so/oxy/bloom/video/BloomVideoModule.kt"
        ),
    ),
    (
        "Native/BloomVideo/android/so/oxy/bloom/video/BloomVideoPackage.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomVideo/android/so/oxy/bloom/video/BloomVideoPackage.kt"
        ),
    ),
    (
        "Native/BloomVideo/android/so/oxy/bloom/video/Startup.kt",
        include_str!("../../../../stdlib/Bloom/Native/BloomVideo/android/so/oxy/bloom/video/Startup.kt"),
    ),
    (
        "Native/BloomVideo/android/so/oxy/bloom/video/BloomVideoView.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomVideo/android/so/oxy/bloom/video/BloomVideoView.kt"
        ),
    ),
    (
        "Native/BloomVideo/android/so/oxy/bloom/video/BloomVideoViewManager.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomVideo/android/so/oxy/bloom/video/BloomVideoViewManager.kt"
        ),
    ),
    (
        "Native/BloomVideo/android/so/oxy/bloom/video/Players.kt",
        include_str!("../../../../stdlib/Bloom/Native/BloomVideo/android/so/oxy/bloom/video/Players.kt"),
    ),
    (
        "Native/BloomVideo/android/so/oxy/bloom/video/Sources.kt",
        include_str!("../../../../stdlib/Bloom/Native/BloomVideo/android/so/oxy/bloom/video/Sources.kt"),
    ),
    (
        "Native/BloomSplash/android/so/oxy/bloom/splash/BloomSplashModule.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomSplash/android/so/oxy/bloom/splash/BloomSplashModule.kt"
        ),
    ),
    (
        "Native/BloomSplash/android/so/oxy/bloom/splash/BloomSplashPackage.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomSplash/android/so/oxy/bloom/splash/BloomSplashPackage.kt"
        ),
    ),
    (
        "Native/BloomDocuments/android/so/oxy/bloom/documents/BloomDocumentsModule.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomDocuments/android/so/oxy/bloom/documents/BloomDocumentsModule.kt"
        ),
    ),
    (
        "Native/BloomDocuments/android/so/oxy/bloom/documents/BloomDocumentsPackage.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomDocuments/android/so/oxy/bloom/documents/BloomDocumentsPackage.kt"
        ),
    ),
    (
        "Native/BloomDocuments/ios/BloomDocuments.swift",
        include_str!("../../../../stdlib/Bloom/Native/BloomDocuments/ios/BloomDocuments.swift"),
    ),
    (
        "Native/BloomPasteboard/android/so/oxy/bloom/pasteboard/BloomPasteboardModule.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomPasteboard/android/so/oxy/bloom/pasteboard/BloomPasteboardModule.kt"
        ),
    ),
    (
        "Native/BloomPasteboard/android/so/oxy/bloom/pasteboard/BloomPasteboardPackage.kt",
        include_str!(
            "../../../../stdlib/Bloom/Native/BloomPasteboard/android/so/oxy/bloom/pasteboard/BloomPasteboardPackage.kt"
        ),
    ),
    (
        "Native/BloomPasteboard/ios/BloomPasteboard.swift",
        include_str!("../../../../stdlib/Bloom/Native/BloomPasteboard/ios/BloomPasteboard.swift"),
    ),
    (
        "Native/BloomGeolocation/ios/BloomGeolocation.swift",
        include_str!("../../../../stdlib/Bloom/Native/BloomGeolocation/ios/BloomGeolocation.swift"),
    ),
    (
        "Native/BloomSplash/android/so/oxy/bloom/splash/SplashHold.kt",
        include_str!("../../../../stdlib/Bloom/Native/BloomSplash/android/so/oxy/bloom/splash/SplashHold.kt"),
    ),
];

/// The `extern native` interfaces the standard library declares.
pub fn native_modules() -> Vec<crate::native::Module> {
    SOURCES
        .iter()
        .filter(|(n, _)| n.ends_with(".bloom"))
        .flat_map(|(_, text)| crate::native::modules(text).unwrap_or_default())
        .collect()
}

/// The generated files beside the sources: each native interface's codegen specs and bridge.
fn generated() -> Vec<(String, String)> {
    native_modules().iter().flat_map(crate::native::Module::generated).collect()
}

thread_local! {
    static WRITTEN: RefCell<BTreeSet<PathBuf>> = const { RefCell::new(BTreeSet::new()) };
}

/// Where the standard library is written for the package at `root`.
pub fn dir(root: &Path) -> PathBuf {
    root.join(".bloom").join("std").join(MODULE)
}

/// The files an older compiler wrote into the standard library that it no longer has: the web forks of the files whose React
/// fork went with the React kit (each is now the file itself).
const RETIRED: &[&str] = &["system-dialogs.web.ts", "illustration-canvas.web.ts"];

/// Writes the standard library under `root` (when it differs from what is there) and
/// returns its `.bloom` files.
pub fn ensure(root: &Path) -> Vec<PathBuf> {
    let dir = dir(root);
    let first = WRITTEN.with(|w| w.borrow_mut().insert(dir.clone()));
    if first {
        let _ = std::fs::create_dir_all(&dir);
        let generated = generated();
        let files = SOURCES
            .iter()
            .chain(NATIVE_SOURCES)
            .map(|(n, c)| (*n, *c))
            .chain(generated.iter().map(|(n, c)| (n.as_str(), c.as_str())));
        // A file an older compiler wrote that is gone: a web fork left beside the file it was folded into would still be read in its place.
        for name in RETIRED {
            let _ = std::fs::remove_file(dir.join(name));
        }
        for (name, contents) in files {
            let path = dir.join(name);
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            if std::fs::read_to_string(&path).ok().as_deref() == Some(contents) {
                continue;
            }
            // Written whole, then renamed: a bundler's workers may read it meanwhile. The temporary name is this
            // write's own: two threads writing the same package's library (a process's tests run side by side) under
            // one name truncated each other's copy, and one renamed a half-written file into place.
            static WRITES: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
            let tmp = path.with_file_name(format!(
                ".{}.{}.{}.tmp",
                path.file_name().unwrap_or_default().to_string_lossy(),
                std::process::id(),
                WRITES.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
            ));
            if std::fs::write(&tmp, contents).is_ok() {
                let _ = std::fs::rename(&tmp, &path);
                crate::ts::files_changed();
            }
        }
    }
    SOURCES.iter().filter(|(n, _)| n.ends_with(".bloom")).map(|(n, _)| dir.join(n)).collect()
}

/// Where the file at `path` imports the string helpers from: the standard library's `text.ts`
/// in a package whose standard library is written (`./text` from the standard library itself),
/// `None` elsewhere (the language's index has them too).
pub fn text_module(path: &Path) -> Option<String> {
    let path = crate::modules::absolute(path);
    if contains(&path) {
        return Some("./text".into());
    }
    let root = crate::modules::find_root(&path)?;
    let text = dir(&root).join("text.ts");
    if !text.is_file() {
        return None;
    }
    let from = path.parent()?;
    let specifier = crate::modules::relative_specifier(from, &dir(&root).join("text"));
    Some(specifier)
}

/// `path` is one of the standard library's files.
pub fn contains(path: &Path) -> bool {
    path.parent().is_some_and(|p| p.ends_with(Path::new(".bloom/std").join(MODULE)))
}

// ---- the reference ---------------------------------------------------------------

/// `text` cut where its body or value starts: the first `{` or ` = ` outside brackets.
fn signature(text: &str) -> String {
    let mut depth = 0i32;
    let bytes = text.as_bytes();
    let mut in_string = false;
    for (i, &b) in bytes.iter().enumerate() {
        match b {
            b'"' => in_string = !in_string,
            _ if in_string => {}
            b'(' | b'[' | b'<' => depth += 1,
            b')' | b']' => depth -= 1,
            b'>' if i > 0 && bytes[i - 1] != b'-' => depth -= 1,
            b'{' if depth <= 0 => return text[..i].trim_end().to_string(),
            b'=' if depth <= 0 && i > 0 && bytes[i - 1] == b' ' && bytes.get(i + 1) == Some(&b' ') => {
                return text[..i].trim_end().to_string();
            }
            _ => {}
        }
    }
    text.trim_end().to_string()
}

fn parens_open(text: &str) -> bool {
    text.matches('(').count() > text.matches(')').count()
}

/// The `// …` lines that open a file, as Markdown (an indented block is code).
fn intro(source: &str) -> String {
    let mut out = String::new();
    let mut code = false;
    for line in source.lines() {
        let Some(rest) = line.strip_prefix("//").filter(|_| !line.starts_with("///")) else { break };
        let rest = rest.strip_prefix(' ').unwrap_or(rest);
        let indented = rest.starts_with("    ");
        if indented && !code {
            out.push_str("```swift\n");
            code = true;
        } else if !indented && code && !rest.is_empty() {
            out.push_str("```\n\n");
            code = false;
        }
        if code {
            if !rest.is_empty() {
                out.push_str(&rest[4..]);
            }
        } else {
            out.push_str(rest);
        }
        out.push('\n');
    }
    if code {
        while out.ends_with("\n\n") {
            out.pop();
        }
        out.push_str("```\n");
    }
    out.trim_end().to_string()
}

/// The reference of the standard library (`docs/bloom-stdlib.mdx`), from its sources:
/// each file's opening comment, then its public types, members and functions with
/// their `///` docs.
pub fn reference() -> String {
    let mut out = String::from(
        "---\ntitle: The Bloom standard library\ndescription: Every public type, member and function of the modules that ship with the toolchain (ADR 0002, section 3). Generated from stdlib/Bloom.\n---\n\n{/* Generated by `BLOOM_BLESS=1 cargo test -p bloom_lang --test lang stdlib::the_reference_is_generated_from_the_sources`, from stdlib/Bloom/*.bloom. Do not edit by hand. */}\n\n# The Bloom standard library\n\nThe standard library is implicit in every package file: its names need no `import`, and a\nfile imports exactly what it uses. A name the package declares itself shadows it. It is\nwritten in Bloom over a small set of JS primitives (`stdlib/Bloom/runtime.ts`) that only it\nsees. Members marked `static` are called on the type (`Date.now`, `URL.parse(…)`); the others\non a value (`\"a b\".components(separatedBy: \" \")`).\n",
    );
    for (name, source) in SOURCES.iter().filter(|(n, _)| n.ends_with(".bloom")) {
        let module = name.trim_end_matches(".bloom");
        out.push_str(&format!("\n## {module}\n\n"));
        let lead = intro(source);
        if !lead.is_empty() {
            out.push_str(&lead);
            out.push('\n');
        }
        let lines: Vec<&str> = source.lines().collect();
        let mut docs: Vec<String> = Vec::new();
        // The open `extension X` / `struct X` / `enum X` at column 0, and whether it is listed.
        let mut container: Option<bool> = None;
        // Its name (a nested type's section is `Outer.Inner`), and a nested type's open body:
        // the line that closes it.
        let mut outer: Option<String> = None;
        let mut nested_close: Option<String> = None;
        let mut i = 0;
        while i < lines.len() {
            let line = lines[i];
            let trimmed = line.trim_start();
            i += 1;
            if let Some(doc) = trimmed.strip_prefix("///") {
                docs.push(doc.trim().to_string());
                continue;
            }
            if line == "}" {
                container = None;
                outer = None;
                nested_close = None;
                docs.clear();
                continue;
            }
            if nested_close.as_deref() == Some(line.trim_end()) {
                nested_close = None;
                docs.clear();
                continue;
            }
            let top = !line.starts_with(' ');
            if top && line.starts_with("extern module") {
                container = Some(false);
                docs.clear();
                continue;
            }
            let extension = top && (line.starts_with("extension ") || line.starts_with("public extension "));
            let declares = trimmed.starts_with("public ") || (extension && container.is_none());
            let case = !top && container == Some(true) && trimmed.starts_with("case ");
            if !declares && !case {
                if !trimmed.starts_with('@') {
                    docs.clear();
                }
                continue;
            }
            let mut header = trimmed.to_string();
            while parens_open(&header) && i < lines.len() {
                header.push(' ');
                header.push_str(lines[i].trim());
                i += 1;
            }
            let header = header.replace("( ", "(").replace(", )", ")").replace(",)", ")");
            let sig = signature(&header);
            let sig = sig.strip_prefix("public ").unwrap_or(&sig).to_string();
            let doc = docs.join(" ");
            docs.clear();
            let opens = line.trim_end().ends_with('{') && !line.trim_end().ends_with("{ }");
            let is_type = top && (sig.starts_with("struct ") || sig.starts_with("enum ") || extension);
            // A nested type: a section of its own, under its path (`enum Locale.HourCycle`).
            let nested = ["struct ", "enum ", "class ", "typealias "]
                .iter()
                .find(|k| sig.starts_with(**k))
                .filter(|_| !top && container == Some(true) && nested_close.is_none());
            if let (Some(keyword), Some(owner)) = (nested, &outer) {
                out.push_str(&format!("\n### `{keyword}{owner}.{}`\n\n", &sig[keyword.len()..]));
                if !doc.is_empty() {
                    out.push_str(&format!("{doc}\n\n"));
                }
                if opens && !line.trim_end().ends_with('}') {
                    let indent = &line[..line.len() - trimmed.len()];
                    nested_close = Some(format!("{indent}}}"));
                }
                continue;
            }
            if is_type {
                outer = sig
                    .split_whitespace()
                    .nth(1)
                    .map(|n| n.split(['<', ':']).next().unwrap_or(n).to_string());
                out.push_str(&format!("\n### `{sig}`\n\n"));
                if !doc.is_empty() {
                    out.push_str(&format!("{doc}\n\n"));
                }
                if opens && !lines[i - 1].trim_end().ends_with('}') {
                    container = Some(true);
                }
                continue;
            }
            if top && container.is_none() || container == Some(false) {
                out.push_str(&format!("\n### `{sig}`\n\n"));
                if !doc.is_empty() {
                    out.push_str(&format!("{doc}\n"));
                }
                continue;
            }
            if container == Some(true) {
                if doc.is_empty() {
                    out.push_str(&format!("- `{sig}`\n"));
                } else {
                    out.push_str(&format!("- `{sig}`: {doc}\n"));
                }
            }
        }
    }
    out
}
