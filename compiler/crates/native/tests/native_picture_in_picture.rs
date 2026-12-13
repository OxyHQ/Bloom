//! Picture in picture on Kotlin: the activity declares it, hands its leaving and its mode changes to the runtime, and draws the app inside
//! the host that shows the floating video alone; the runtime offers the playing video and keeps its window's shape within Android's.

#[test]
fn the_activity_floats_the_playing_video_as_the_reader_leaves() {
    let root = std::env::temp_dir().join(format!("bloom-native-pip-{}", std::process::id()));
    let module = root.join("Sources/Clips");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Clips\",\n  platforms: [.android(26)],\n  app: App(id: \"org.example.clips\"),\n  targets: [.module(\"Clips\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  var body: some View {\n    Video(url: URL.parse(\"https://example.org/a.m3u8\")!).allowsPictureInPicture(true).startsPictureInPictureAutomatically(true).onNextVideo { }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kt: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(
        kt.contains("startsPictureInPictureAutomatically = true") && kt.contains("onNextVideo = {"),
        "{kt}"
    );
    let dir = root.join("project");
    bloom_native::android::write_project(&dir, &program, "org.example.clips").expect("project");
    let manifest = std::fs::read_to_string(dir.join("app/src/main/AndroidManifest.xml")).unwrap_or_default();
    let activity = std::fs::read_to_string(dir.join("app/src/main/kotlin/org/example/clips/MainActivity.kt"))
        .unwrap_or_default();
    let runtime: String = bloom_native::android::runtime_sources(&program)
        .into_iter()
        .filter(|file| file.path.ends_with("PictureInPicture.kt") || file.path.ends_with("Video.kt"))
        .map(|file| file.text)
        .collect();
    let lifecycle = bloom_native::android::runtime_sources(&program)
        .into_iter()
        .find(|file| file.path.ends_with("MediaLifecycle.kt"))
        .map(|file| file.text)
        .unwrap_or_default();
    assert!(lifecycle.contains("internal object MediaLifecycle"), "every app compiles the media's lifecycle");
    let material = bloom_native::android::runtime_sources(&program)
        .into_iter()
        .find(|file| file.path.ends_with("Material.kt"))
        .map(|file| file.text)
        .unwrap_or_default();
    let _ = std::fs::remove_dir_all(&root);
    // The window's glass (a tab bar) draws in the root's overlay, over the video alone: it hides in the window.
    assert!(material.contains("if (!canvas.isHardwareAccelerated || BloomPictureInPicture.active) return"));
    assert!(manifest.contains("android:supportsPictureInPicture=\"true\""), "{manifest}");
    assert!(
        activity.contains("override fun onUserLeaveHint()")
            && activity.contains("so.oxy.bloom.ui.BloomPictureInPicture.leaving(this)")
            && activity
                .contains("override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean")
            && activity.contains("so.oxy.bloom.ui.BloomPictureInPicture.changed(isInPictureInPictureMode)")
            && activity.contains("so.oxy.bloom.ui.PictureInPictureHost {"),
        "{activity}"
    );
    for want in [
        "object BloomPictureInPicture",
        "setAutoEnterEnabled(slot != null)",
        "host.enterPictureInPictureMode(p)",
        "BloomPictureInPicture.offer(slot, pipBounds[0], transport)",
        "if (!fullscreen && !pipped) VideoPicture(slot, Modifier.fillMaxSize())",
        // A muted preview of a feed never floats; a reel or a watched video with its sound does.
        // Only a video that starts it on its own floats (expo-video's pair): off by default.
        "val floats = allowsPictureInPicture && startsPictureInPictureAutomatically",
        "val offersPip = floats && playing && !muted",
        // The window's buttons: play and pause first, then next, then previous, laid out in transport order.
        "val worth = listOfNotNull(PLAY_PAUSE, NEXT.takeIf { next }, PREVIOUS.takeIf { previous })",
        "return listOf(PREVIOUS, PLAY_PAUSE, NEXT).filter { it in kept }",
        "builder.setActions(actions(host, slot))",
        "androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED",
        // The window's shape within Android's 2.39:1 to 1:2.39 (a tall reel floats tall).
        "val clamped = ratio.coerceIn(1f / 2.39f, 2.39f)",
        // The theme's wrappers are unwrapped to reach the activity, and androidx's listener hears the mode.
        "LocalContext.current.pipActivity()",
        "modes.addOnPictureInPictureModeChangedListener(listener)",
        // The app leaving the front pauses every video (the window keeps it in front, so the floating one plays on): one rule, the
        // runtime's, followed from the first video that plays, and nothing starts behind the app.
        "so.oxy.bloom.std.AppForeground.observe(MediaLifecycle::moved)",
        "if (!MediaLifecycle.starting(media)) return",
        "MediaLifecycle.stopped(media)",
        "VideoPool.pauseNow(this@VideoPlayer)",
    ] {
        assert!(runtime.contains(want), "{want}");
    }
}
