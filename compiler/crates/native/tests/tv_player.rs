//! The TV player (`docs/tv.mdx` §4): in the TV host (`LocalTv`, which `BloomTvHost` provides) a `Video` with controls is driven by the
//! remote. Its picture takes the focus; the centre plays or pauses, left and right seek ten seconds, and with the controls hidden up and
//! down are the app's previous and next videos; the media keys work wherever the player's focus is; Back hides the controls before it
//! leaves; and its media session is always on, its previous and next the app's. No emulator runs here, so the runtime's source holds it.

use std::path::Path;

fn runtime(file: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(file),
    )
    .unwrap_or_else(|e| panic!("{file}: {e}"))
}

#[test]
fn the_host_chooses_the_tv_player() {
    let tv = runtime("Tv.kt");
    assert!(tv.contains("val LocalTv = staticCompositionLocalOf { false }"));
    assert!(tv.contains("CompositionLocalProvider(LocalTv provides true)"));
    let video = runtime("Video.kt");
    assert!(video.contains("val remote = LocalTv.current && drawn"));
    assert!(video.contains("remote = remote, onPrevious = onPreviousVideo, onNext = onNextVideo"));
}

#[test]
fn the_remotes_keys_are_the_players() {
    let tv = runtime("Tv.kt");
    for line in [
        "KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK -> return RemoteAction.playPause",
        "KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> return RemoteAction.forward",
        "KeyEvent.KEYCODE_MEDIA_REWIND -> return RemoteAction.back",
        "KeyEvent.KEYCODE_MEDIA_NEXT -> return if (hasNext) RemoteAction.next else null",
        "KeyEvent.KEYCODE_MEDIA_PREVIOUS -> return if (hasPrevious) RemoteAction.previous else null",
        "KeyEvent.KEYCODE_CAPTIONS -> return RemoteAction.captions",
        // The D-pad only on the picture: a control of the bar keeps its own.
        "if (!onPicture) return null",
        "KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> RemoteAction.playPause",
        "KeyEvent.KEYCODE_DPAD_LEFT -> RemoteAction.back",
        "KeyEvent.KEYCODE_DPAD_RIGHT -> RemoteAction.forward",
        "KeyEvent.KEYCODE_DPAD_UP -> if (!shown && hasPrevious) RemoteAction.previous else RemoteAction.show",
        // Down: into the bar when it is shown, else the next video.
        "shown -> null\n      hasNext -> RemoteAction.next",
    ] {
        assert!(tv.contains(line), "Tv.kt: {line}");
    }
    let controls = runtime("VideoControls.kt");
    assert!(controls.contains("remoteAction(code, onPicture, shown, onPrevious != null, onNext != null)"));
    assert!(controls.contains("RemoteAction.back -> seekTo(player.currentTime - SKIP_SECONDS)"));
    // Back hides the controls first; the picture takes the focus as the player is drawn and as they hide.
    assert!(controls.contains("BackHandler(enabled = shown && LocalBackInFront.current) { shown = false }"));
    // Back is never a key that shows the controls: shown on its down, their handler would take its up, and Back would never leave.
    assert!(controls.contains(
        "if (code == android.view.KeyEvent.KEYCODE_BACK || code == android.view.KeyEvent.KEYCODE_ESCAPE) return@onKeyEvent false"
    ));
    assert!(
        controls.contains("LaunchedEffect(shown) { if (!shown) runCatching { picture.requestFocus() } }")
    );
    // The TV's player is the whole screen: no full-screen button.
    assert!(controls.contains("if (!remote) {\n                    ChromeButton("));
}

#[test]
fn the_tv_players_media_session_is_always_on() {
    let video = runtime("Video.kt");
    assert!(video.contains("if ((now != null || slot.remote) && context != null)"));
    assert!(video.contains("val session = if (slot.remote) remotePlayer(exo, slot) else exo"));
    assert!(video.contains(".addIf(Player.COMMAND_SEEK_TO_NEXT, slot.onNext != null)"));
    assert!(video.contains("val next = slot.onNext ?: return super.seekToNext()"));
}
