//! The TV player (`docs/tv.mdx` §4): in the TV host (`LocalTv`, which `BloomTvHost` provides) a `Video` with controls is driven by the
//! remote, as a TV app's player for short and long videos. Its picture takes the focus; the centre plays or pauses, left and right seek
//! ten seconds. Playing, up and down are the app's previous and next videos (a vertical pager, the next source sliding in from its side);
//! paused, the chrome rises over the app's shelf (`.playerShelf`), up goes to its actions (`.playerActions`, each with its count and
//! state) and down to the shelf. The media keys work wherever the player's focus is; Back closes the actions or the shelf, then the chrome,
//! then leaves; and its media session is always on, its previous and next the app's. No emulator runs here, so the runtime's source holds it.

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
    assert!(
        video.contains("actions = playerActions.orEmpty(), onAction = onPlayerAction, shelf = playerShelf")
    );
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
        // The D-pad only on the picture: a control of the chrome keeps its own.
        "if (!onPicture) return null",
        "KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> RemoteAction.playPause",
        "KeyEvent.KEYCODE_DPAD_LEFT -> RemoteAction.back",
        "KeyEvent.KEYCODE_DPAD_RIGHT -> RemoteAction.forward",
        // Playing, up and down page through the queue; paused, they reach the actions and the shelf.
        "KeyEvent.KEYCODE_DPAD_UP -> when {\n      playing -> if (hasPrevious) RemoteAction.previous else RemoteAction.show\n      hasActions -> RemoteAction.actions",
        "KeyEvent.KEYCODE_DPAD_DOWN -> when {\n      playing -> if (hasNext) RemoteAction.next else RemoteAction.show\n      hasShelf -> RemoteAction.shelf",
    ] {
        assert!(tv.contains(line), "Tv.kt: {line}");
    }
    let controls = runtime("VideoControls.kt");
    assert!(controls.contains(
        "remoteAction(code, onPicture || onSkip, playing, onPrevious != null, onNext != null, actionsRow, shelf != null)"
    ));
    assert!(controls.contains("RemoteAction.back -> seekTo(player.currentTime - SKIP_SECONDS)"));
    // Up from the paused picture focuses the first action, down the shelf (both inside the picture's bounds, so the keys go there).
    assert!(controls.contains("RemoteAction.actions -> if (shown) runCatching { bar.requestFocus() }"));
    assert!(controls.contains("RemoteAction.shelf -> if (shown) runCatching { shelfFocus.requestFocus() }"));
    // From the actions down comes back to the picture; from the shelf's top, up does.
    assert!(controls.contains("if (inActions && (up || code == android.view.KeyEvent.KEYCODE_DPAD_DOWN))"));
    assert!(controls.contains(
        "if (down && !focusManager.moveFocus(FocusDirection.Up)) runCatching { picture.requestFocus() }"
    ));
    // Back is never a key that shows the controls: shown on its down, their handler would take its up, and Back would never leave.
    assert!(controls.contains(
        "if (code == android.view.KeyEvent.KEYCODE_BACK || code == android.view.KeyEvent.KEYCODE_ESCAPE) return@onKeyEvent false"
    ));
    assert!(controls.contains("LaunchedEffect(shown) { if (!shown) toPicture() }"));
    // Playing again, the focus leaves the actions and the shelf for the picture.
    assert!(
        controls.contains("LaunchedEffect(playing) { if (playing && (inActions || inShelf)) toPicture() }")
    );
    // The TV's player is the whole screen: no full-screen button.
    assert!(controls.contains("if (!remote) {\n                    ChromeButton("));
}

#[test]
fn back_closes_the_deepest_layer_first() {
    let controls = runtime("VideoControls.kt");
    let chrome =
        controls.find("BackHandler(enabled = shown && front) { shown = false }").expect("the chrome's Back");
    let layers = controls
        .find("BackHandler(enabled = (inActions || inShelf) && front) { runCatching { picture.requestFocus() } }")
        .expect("the actions' and the shelf's Back");
    // The handler registered last answers first: the layers' after the chrome's.
    assert!(layers > chrome);
}

#[test]
fn paused_the_chrome_rises_over_the_shelf() {
    let controls = runtime("VideoControls.kt");
    assert!(
        controls
            .contains("if (!playing && !busy) TvPausedGlyph(words.play, Modifier.align(Alignment.Center))")
    );
    assert!(controls.contains("paused && shelf != null,"));
    assert!(controls.contains("if (paused) TV_SCRIM_PAUSED else TV_SCRIM_PLAYING"));
    // The actions' row and the shelf keep the D-pad's moves; a request for the focus elsewhere still leaves them.
    assert_eq!(
        controls.matches("onExit = { if (isDpadMove(requestedFocusDirection)) cancelFocusChange() }").count(),
        2
    );
    // An action: its glyph and its count, selected while on, named for assistive technology.
    assert!(controls.contains(
        "data class VideoAction(val label: String, val icon: IconData, val count: String? = null, val on: Boolean = false)"
    ));
    assert!(controls.contains("selected = action.on,"));
    assert!(controls.contains("iconOnly = count == null,"));
    // No shadow anywhere in the chrome.
    assert!(!controls.contains("shadow("));
}

#[test]
fn a_turn_of_the_pager_slides_the_next_source_in() {
    let video = runtime("Video.kt");
    assert!(video.contains("val onPreviousVideo = onPreviousVideo?.let { go -> { turning = -1; go() } }"));
    assert!(video.contains("val onNextVideo = onNextVideo?.let { go -> { turning = 1; go() } }"));
    assert!(video.contains("Animatable(if (tv) turning.toFloat() else 0f)"));
    assert!(video.contains("graphicsLayer { translationY = slide.value * size.height }"));
}

#[test]
fn the_tv_players_media_session_is_always_on() {
    let video = runtime("Video.kt");
    assert!(video.contains("if ((now != null || slot.remote) && context != null)"));
    assert!(video.contains("val session = if (slot.remote) remotePlayer(exo, slot) else exo"));
    assert!(video.contains(".addIf(Player.COMMAND_SEEK_TO_NEXT, slot.onNext != null)"));
    assert!(video.contains("val next = slot.onNext ?: return super.seekToNext()"));
}

#[test]
fn the_tv_chrome_chooses_captions() {
    let controls = runtime("VideoControls.kt");
    // Up from the paused picture reaches the row when it has actions or captions: a film with tracks and no actions still reaches them.
    assert!(controls.contains("val actionsRow = actions.isNotEmpty() || player.captions.isNotEmpty()"));
    assert!(controls.contains("onNext != null, actionsRow, shelf != null)"));
    // The chrome gets the tracks, the one on and the choice; its menu keeps the controls shown while it is open.
    assert!(
        controls.contains("captions = player.captions,\n              captionChoice = slot.captionChoice,")
    );
    assert!(controls.contains("captionsOpen = menuBinding({ captionsOpen }) { captionsOpen = it },"));
    // Captions is a Button whose menu (the anchored panel on a TV, `Menu`) is Off, then each track; the first stop when there are no actions.
    assert!(controls.contains(
        "// Captions: the row's last stop (the first when there are no actions).\n          if (captions.isNotEmpty()) {\n            val on = captions.getOrNull(captionChoice)\n            Menu("
    ));
    assert!(controls.contains("modifier = (if (actions.isEmpty()) Modifier.focusRequester(bar) else Modifier).semantics { contentDescription = words.captions },"));
    assert!(controls.contains("Section(selection = MenuSelection({ captionChoice }, { next: Int -> onCaption(next) })) {\n                Item(words.captionsOff, tag = -1)"));
    // On a TV a menu is always the anchored panel the D-pad moves through, never the engine's glass menu.
    assert!(
        runtime("Controls.kt")
            .contains("if (menuStyle != MenuStyle.sheet && supportsGlassMenu() && !LocalTv.current) {")
    );
}

#[test]
fn a_skip_range_is_offered_while_the_playhead_is_inside_it() {
    let controls = runtime("VideoControls.kt");
    // The model the DOM shares (`skipRangeAt` in `video-controls-model.ts`): from its start, up to but not at its end; one that ends
    // first is never offered, nor one past a known end; the press goes to its end, never past the media's.
    assert!(
        controls.contains("data class VideoSkipRange(val start: Double, val end: Double, val label: String)")
    );
    assert!(controls.contains(
        "r.start.isFinite() && r.end.isFinite() && r.end > r.start && !(known && r.start >= duration) &&"
    ));
    assert!(controls.contains("seconds >= maxOf(0.0, r.start) && seconds < r.end"));
    assert!(
        controls
            .contains("if (duration.isFinite() && duration > 0) minOf(range.end, duration) else range.end")
    );
    // None while the end's layers are up; the Button stands with the controls shown or not, over them when they are.
    assert!(controls.contains(
        "val skipping = if (upNextShown || (ended && !endScreen.isNullOrEmpty() && onEndScreen != null)) null"
    ));
    assert!(controls.contains("seekTo(skipTarget(skipping, duration))"));
    // On a TV it takes the focus from the picture as it appears and as the controls hide, and gives it back as it goes.
    assert!(controls.contains("LaunchedEffect(skipping != null, shown) {"));
    assert!(controls.contains("if (onPicture) runCatching { skipFocus.requestFocus() }"));
    assert!(controls.contains(
        "} else if (skipHeld) {\n        skipHeld = false\n        runCatching { picture.requestFocus() }"
    ));
    // On Skip, its Button takes the centre and every other key stays the picture's.
    assert!(controls.contains("onSkip = it.isFocused"));
    // Both the phone's player and the full-screen one carry the ranges.
    let video = runtime("Video.kt");
    assert_eq!(video.matches("skipRanges = skipRanges.orEmpty(),").count(), 2);
}
