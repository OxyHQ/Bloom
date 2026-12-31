//! The TV player (`docs/tv.mdx` §4): in the TV host (`LocalTv`, which `BloomTvHost` provides) a `Video` with controls is driven by the
//! remote, as a TV app's player for short and long videos. Its picture takes the focus; the centre plays or pauses, left and right seek
//! ten seconds. Up goes to the app's actions (`.playerActions`, each with its count and state), playing or paused, and is the previous
//! video only in a player without them; playing, down is the next video (a vertical pager, the next source sliding in from its side);
//! paused, the chrome rises over the app's shelf (`.playerShelf`) and down goes to it. The media keys work wherever the player's focus is; Back closes the actions or the shelf, then the chrome,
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
        // Up reaches the actions, playing or paused (a TV app's: Like is one key away while it plays); the previous video only without them.
        // Playing, down pages through the queue; paused, it reaches the shelf.
        "KeyEvent.KEYCODE_DPAD_UP -> when {\n      hasActions -> RemoteAction.actions\n      playing && hasPrevious -> RemoteAction.previous",
        "KeyEvent.KEYCODE_DPAD_DOWN -> when {\n      playing -> if (hasNext) RemoteAction.next else RemoteAction.show\n      hasShelf -> RemoteAction.shelf",
    ] {
        assert!(tv.contains(line), "Tv.kt: {line}");
    }
    let controls = runtime("VideoControls.kt");
    assert!(controls.contains(
        "remoteAction(code, onPicture || onSkip, playing, onPrevious != null, onNext != null, actionsRow, shelf != null)"
    ));
    // Left and right on the scrubber (the focused picture) and the media keys seek a TV app's five seconds.
    assert!(controls.contains("internal const val TV_SEEK_SECONDS = 5.0"));
    assert!(controls.contains("RemoteAction.back -> seekTo(player.currentTime - TV_SEEK_SECONDS)"));
    assert!(controls.contains("RemoteAction.forward -> seekTo(player.currentTime + TV_SEEK_SECONDS)"));
    // Up from the picture focuses the first action, down from the paused one the shelf (both inside the picture's bounds, so the keys go there).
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
    // Hiding the chrome never moves the focus (`hiding_the_chrome_keeps_the_focus`).
    assert!(!controls.contains("LaunchedEffect(shown) { if (!shown) toPicture() }"));
    // Playing again, the focus leaves the chrome's controls, the card and the shelf for the picture.
    assert!(controls.contains("if (playing && (inActions || inShelf || inInfo || cardOpen)) {"));
    // The TV's player is the whole screen: no full-screen button.
    assert!(controls.contains("if (!remote) {\n                    ChromeButton("));
}

#[test]
fn back_closes_the_deepest_layer_first() {
    let controls = runtime("VideoControls.kt");
    let chrome =
        controls.find("BackHandler(enabled = shown && front) { shown = false }").expect("the chrome's Back");
    let layers = controls
        .find("BackHandler(enabled = (inActions || inShelf || inInfo) && front) { runCatching { picture.requestFocus() } }")
        .expect("the actions', the caption's, the author's and the shelf's Back");
    let card = controls.find("BackHandler(enabled = cardOpen && front) {").expect("the author card's Back");
    // The handler registered last answers first: the card's, then the layers', then the chrome's.
    assert!(layers > chrome);
    assert!(card > layers);
    // Closing the card gives the author the focus back.
    assert!(controls.contains("      cardOpen = false\n      runCatching { authorFocus.requestFocus() }"));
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
    // The chrome's row (the caption, the author, the actions), the shelf and the author's card keep the D-pad's moves; a request for the
    // focus elsewhere still leaves them.
    assert_eq!(
        controls.matches("onExit = { if (isDpadMove(requestedFocusDirection)) cancelFocusChange() }").count(),
        3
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
    assert!(controls.contains(
        "val actionsRow = actions.isNotEmpty() || player.captions.isNotEmpty() || slot.audios.size > 1"
    ));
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
    // Audio: the stream's audio tracks, a menu only with two or more; down reaches it when nothing is before it.
    assert!(controls.contains(
        "if (audios.size > 1) {\n          val playing = audios.getOrNull(audioChoice) ?: audios.first()"
    ));
    let video = runtime("Video.kt");
    assert!(video.contains(
        "if (group.type != C.TRACK_TYPE_AUDIO || group.length == 0 || !group.isTrackSupported(0)) continue"
    ));
    assert!(
        video.contains(".setOverrideForType(androidx.media3.common.TrackSelectionOverride(audio.group, 0))")
    );
    // On a TV a menu's control is its Button, the one focus stop (with the Button's focus look) that opens it: no pressable box around it.
    assert!(runtime("Controls.kt").contains("if (LocalTv.current) anchor else anchor.clickable("));
    assert!(runtime("Views.kt").contains(
        "val press: (() -> Unit)? = if (onPress == null && link == null && trigger != null && !LocalTv.current) null else {"
    ));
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
    // On a TV it takes the focus from the picture as it appears (never as the controls hide), and gives it back as it goes.
    assert!(controls.contains("LaunchedEffect(skipping != null) {"));
    assert!(!controls.contains("LaunchedEffect(skipping != null, shown) {"));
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

#[test]
fn the_chrome_comes_and_goes_as_a_tv_apps() {
    let controls = runtime("VideoControls.kt");
    // In on `enter` as a key shows it, away on `recede` 4.5 s after the last key while it plays.
    assert!(controls.contains("internal const val TV_CHROME_HIDE_MS = 4500L"));
    assert!(controls.contains("delay(if (remote) TV_CHROME_HIDE_MS else CONTROLS_HIDE_MS)"));
    assert!(controls.contains(
        "val tvSeen by animateFloatAsState(if (shown) 1f else 0f, if (shown) TvMotion.enter else TvMotion.recede, label = \"tv-chrome\")"
    ));
    let scale = runtime("Scale.generated.kt");
    assert!(scale.contains("val enter: TweenSpec<Float> = tween(300,"));
    assert!(scale.contains("val recede: TweenSpec<Float> = tween(1000,"));
    // The card open keeps it.
    assert!(controls.contains("if (shown && playing && scrub == null && menus == 0 && !cardOpen) {"));
}

#[test]
fn the_focused_picture_is_the_scrubber() {
    let controls = runtime("VideoControls.kt");
    assert!(controls.contains("scrubbing = onPicture,"));
    // Its line thickens and its knob shows while focused, in a box of one height.
    assert!(controls.contains("modifier.height(TV_SCRUBBER_KNOB).semantics {"));
    assert!(controls.contains("if (t > 0f) drawCircle(ink, radius = TV_SCRUBBER_KNOB.toPx() / 2f * t"));
}

#[test]
fn the_caption_opens_and_the_author_opens_a_card() {
    let controls = runtime("VideoControls.kt");
    // What it plays from at the top's leading corner, unless the card covers it.
    assert!(controls.contains("val from = player.nowPlaying?.from"));
    assert!(controls.contains("if (from != null && !cardOpen) {"));
    // The caption, focused, scrolls its whole text and its age: up at its top to the author, down at its end to the picture.
    assert!(controls.contains("BasicText(text?.takeIf { it.isNotEmpty() } ?: title, style = Font.body2Regular.copy(color = Colors.foreground))"));
    assert!(
        controls.contains("if (age != null) BasicText(age, style = Font.caption1Medium.copy(color = faint))")
    );
    assert!(controls.contains(
        "if (scroll.value > 0) scope.launch { scroll.animateScrollBy(-step) } else above?.let { runCatching { it.requestFocus() } }"
    ));
    assert!(controls.contains(
        "if (scroll.value < scroll.maxValue) scope.launch { scroll.animateScrollBy(step) } else runCatching { below.requestFocus() }"
    ));
    // The author is a stop only with a card: a capsule of the media's scrim while focused; the centre opens the card.
    assert!(controls.contains("onOpenCard = if (authorCard != null) ({ cardOpen = true }) else null,"));
    assert!(
        controls.contains(".background(if (focused) MediaTokens.scrim else Color.Transparent, CircleShape)")
    );
    assert!(controls.contains("if (event.type == KeyEventType.KeyUp) onOpen()"));
    // The card: on the surface, 280 wide at the top's leading corner, the focus taken as it opens.
    assert!(controls.contains(
        "TvAuthorCard(authorCard, cardFocus, Modifier.align(Alignment.TopStart).windowInsetsPadding(sides))"
    ));
    assert!(
        controls
            .contains(".width(Space._280)\n      .background(Colors.surface, RoundedCornerShape(Corner.xl))")
    );
    assert!(controls.contains("runCatching { cardFocus.requestFocus() }"));
    let video = runtime("Video.kt");
    assert!(video.contains("shelf = playerShelf, authorCard = playerAuthorCard,"));
}

#[test]
fn a_video_plays_once_more_then_the_next() {
    let controls = runtime("VideoControls.kt");
    assert!(controls.contains(
        "if (slot.ended == 0 || player.loops || slot.sleepChoice < 0 || slot.slept) return@LaunchedEffect"
    ));
    assert!(controls.contains(
        "        looped = true\n        player.held = false\n        player.seek(0.0)\n        player.play()"
    ));
    assert!(controls.contains("      } else {\n        onNext?.invoke()\n      }"));
}

#[test]
fn a_picture_that_leaves_room_is_rounded() {
    let video = runtime("Video.kt");
    assert!(video.contains("Box(if (remote && slot.fit == ContentFit.contain) Modifier.tvPicture(slot.ratio) else Modifier.fillMaxSize()) {"));
    assert!(video.contains(
        "clip = !fills.value\n      shape = androidx.compose.foundation.shape.RoundedCornerShape(Corner.sm)"
    ));
}

#[test]
fn a_screen_pushed_on_a_tv_fades() {
    let nav = runtime("Navigation.kt");
    assert!(nav.contains("nav.tv = LocalTv.current"));
    assert!(nav.contains("get() = if (tv) TvMotion.fade else ENTER"));
    assert!(nav.contains("get() = if (tv) TvMotion.dismiss else EXIT"));
    assert!(nav.contains("if (tv || shared.zooms(entry.key)) {"));
}

/// Hiding the TV's chrome never moves the focus (`docs/tv.mdx` §4, a TV app's): hidden it stays composed, only its opacity gone, so a
/// control that holds the focus as it hides (Captions, an action, the caption) keeps it; the first key there only shows the chrome, the
/// focus where it was, its up and repeats swallowed. The keys the hidden state defines act at once: the picture's (the pager while it
/// plays, the seek, the centre), Skip's, the media keys and Back. A menu open keeps the chrome shown.
#[test]
fn hiding_the_chrome_keeps_the_focus() {
    let controls = runtime("VideoControls.kt");
    // Composed all along on a TV, faded by its opacity; the phone's controls still leave as they hide.
    assert!(controls.contains("    AnimatedVisibility(\n      shown || remote,"));
    assert!(controls.contains(
        "Modifier.tvChrome(shown, { tvSeen }) {\n            shown = true\n            touch()\n          }"
    ));
    let chrome = &controls[controls.find("private fun Modifier.tvChrome(").expect("tvChrome")..];
    assert!(chrome.contains("graphicsLayer { alpha = seen() }"));
    // Hidden: nothing read by assistive technology, and a touch only shows it.
    assert!(chrome.contains("Modifier.clearAndSetSemantics {}.pointerInput(Unit) {"));
    assert!(chrome.contains("val event = awaitPointerEvent(PointerEventPass.Initial)"));
    assert!(chrome.contains("if (event.changes.any { it.changedToDown() }) show()"));
    assert!(chrome.contains("event.changes.forEach { it.consume() }"));
    // Nothing sends the focus anywhere as it hides.
    assert!(!controls.contains("LaunchedEffect(shown) {"));
    // The first key on a hidden control only shows the chrome; the picture's, Skip's, the media keys and Back pass.
    let gate = &controls[controls.find(".onPreviewKeyEvent { event ->").expect("the hidden chrome's gate")..];
    let gate = &gate[..gate.find(".focusRequester(picture)").expect("before the picture's keys")];
    for line in [
        "if (code == swallowed[0]) {\n        if (event.type == KeyEventType.KeyUp) swallowed[0] = -1\n        return@onPreviewKeyEvent true",
        "if (shown || onPicture || onSkip || event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false",
        "if (code == android.view.KeyEvent.KEYCODE_BACK || code == android.view.KeyEvent.KEYCODE_ESCAPE) return@onPreviewKeyEvent false",
        // `remoteAction` off the picture names only the media keys.
        "if (remoteAction(code, false, playing, onPrevious != null, onNext != null, false, false) != null) return@onPreviewKeyEvent false",
        "swallowed[0] = code\n      shown = true\n      touch()\n      true",
    ] {
        assert!(gate.contains(line), "VideoControls.kt's gate: {line}");
    }
    let tv = runtime("Tv.kt");
    let table = &tv[tv.find("internal fun remoteAction(").unwrap()..];
    assert!(
        table.find("KeyEvent.KEYCODE_CAPTIONS -> return RemoteAction.captions").unwrap()
            < table.find("if (!onPicture) return null").unwrap()
    );
    // A menu open, or the author's card, keeps it shown.
    assert!(controls.contains("if (shown && playing && scrub == null && menus == 0 && !cardOpen) {"));
}

#[test]
fn a_tap_on_the_phones_picture_shows_or_hides_the_controls() {
    // Every phone player's: the first tap shows the controls, a tap while they show hides them; the play island pauses, never the
    // picture (a tap paused the video while the player's own description said it showed the controls).
    let controls = runtime("VideoControls.kt");
    let tap = &controls[controls.find("awaitEachGesture {").expect("the picture's tap")..];
    let tap = &tap[..tap.find("  ) {").expect("the picture's box")];
    assert!(tap.contains("if (side == 0) {\n          shown = !shown"));
    assert!(tap.contains("} else {\n          shown = !shown\n        }"));
    assert!(!tap.contains("togglePlay()"), "a tap on the picture never plays or pauses");
}

#[test]
fn a_turn_draws_the_next_video_on_a_view_of_its_own() {
    // The same screen given the next video (a pager's turn) keeps its place in the composition: its picture is a new TextureView for the
    // new slot, so the slot's surface, shape (the rounded box of a contained clip) and fit are its own, and no frame of the last video is
    // left around a picture of another shape.
    let video = runtime("Video.kt");
    let picture = &video[video.find("internal fun VideoPicture(").expect("the picture")..];
    let picture = &picture[..picture.find("\n}\n").expect("its end")];
    assert!(picture.contains("androidx.compose.runtime.key(slot) {\n    AndroidView("));
    assert!(
        picture.contains("slot.texture = view\n          view.surfaceTextureListener = slot.surfaceListener")
    );
}
