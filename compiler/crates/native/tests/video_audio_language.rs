//! A video's audio language (`Video(…).audioLanguage("es")`, `docs/bloom-language-modifiers.mdx`): a stream with two or more audio
//! renditions (`EXT-X-MEDIA:TYPE=AUDIO`) plays the language the reader chose last on this device if it still has it, else the app's, else
//! its own default, and the settings' Audio menu lists the renditions. The DOM's rule is held by `runtime/web`'s `video-audio.test.ts`;
//! no emulator or simulator runs here, so the Android and iOS runtimes' source holds theirs, and the goldens (`video.kt`, `video.swift`)
//! the modifier's emission.

use std::path::Path;

fn read(dir: &str, file: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime").join(dir).join(file),
    )
    .unwrap_or_else(|e| panic!("{file}: {e}"))
}

#[test]
fn android_prefers_the_remembered_language_then_the_apps_and_keeps_the_choice_by_language() {
    let video = read("android/so/oxy/bloom/ui", "Video.kt");
    // The languages media3 chooses by, most wanted first; with none the stream is left as it was.
    assert!(video.contains("listOfNotNull(remembered, app?.trim())"));
    assert!(video.contains("if (languages.isEmpty()) params else params.buildUpon().setPreferredAudioLanguages(*languages.toTypedArray()).build()"));
    assert!(video.contains("videoAudioLanguages(VideoAudioChoice.remembered(), player.audioLanguage)"));
    // Kept in the app's preferences by language; a rendition with none keeps nothing.
    assert!(video.contains("private const val KEY = \"audioLanguage\""));
    assert!(video.contains("if (language.isNullOrBlank()) return"));
    assert!(video.contains("VideoAudioChoice.remember(audio.language)"));
    // The modifier reaches the player from both `Video` overloads.
    assert!(video.contains("player.audioLanguage = audioLanguage"));
    assert!(video.contains("audioLanguage = audioLanguage,"));
    // The rendition heard is the menu's choice, whoever made it.
    assert!(
        video.contains("sounds.indexOfFirst { it.selected }.takeIf { it >= 0 }?.let { audioChoice = it }")
    );
}

#[test]
fn android_draws_the_audio_menu_in_the_settings_only_with_two_or_more_renditions() {
    let controls = read("android/so/oxy/bloom/ui", "VideoControls.kt");
    let audio = controls.find("if (slot.audios.size >= 2) {").expect("the phone's audio menu");
    let captions = controls.find("if (caps.captions) {").expect("the phone's captions menu");
    let quality =
        controls.find("val qualities = qualityRows(slot.levels)").expect("the phone's quality menu");
    // Next to Captions, before Quality.
    assert!(captions < audio && audio < quality);
    assert!(controls.contains("Submenu(\"${words.audio} · ${heard.label}\") {"));
    assert!(controls.contains(
        "MenuSelection({ slot.audioChoice.coerceAtLeast(0) }, { next: Int -> slot.chooseAudio(next) })"
    ));
}

#[test]
fn ios_lists_the_renditions_and_picks_the_first_by_the_same_rule() {
    let video = read("ios/Sources/BloomUI/Nodes", "Video.swift");
    assert!(video.contains("public func audioLanguage(_ language: String?) -> Video"));
    assert!(video.contains(
        "func videoPickAudio(_ tracks: [VideoAudioOption], remembered: String?, preferred: String?) -> Int"
    ));
    assert!(video.contains("loadMediaSelectionGroup(for: .audible)"));
    // One rendition, or none, leaves the item as it was.
    assert!(video.contains("guard options.count >= 2 else { return }"));
    assert!(video.contains("item.select(options[first], in: group)"));
    assert!(video.contains("if player.audios.count >= 2 {"));
    assert!(video.contains("VideoAudioChoice.remember(player.audios[index].language)"));
}
