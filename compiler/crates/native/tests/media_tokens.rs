//! The media's canvas, ink and scrim (`spec.glass.media`, ADR 0015) are one set of numbers: Android's `MediaTokens` holds the spec's, as
//! the web's `--media-*` tokens are generated from it. The video controls and the media viewer draw no other black or white.

fn read(path: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

#[test]
fn android_draws_the_media_with_the_specs_numbers() {
    let spec = read("../../spec/language.json");
    let media = &spec[spec.find("\"media\": {").expect("spec.glass.media")..];
    let media = &media[..media.find('}').expect("its end")];
    let field = |key: &str| {
        let at = media.find(&format!("\"{key}\": ")).unwrap_or_else(|| panic!("media.{key}")) + key.len() + 4;
        media[at..].split(|c| c == ',' || c == ' ').next().expect(key).trim_matches('"').to_string()
    };
    let hex = |key: &str| field(key).trim_start_matches('#').to_uppercase();
    let video = read("../../../runtime/android/so/oxy/bloom/ui/VideoControls.kt");
    assert!(video.contains(&format!("val canvas = Color(0xFF{})", hex("canvas"))), "the canvas");
    assert!(video.contains(&format!("val ink = Color(0xFF{})", hex("ink"))), "the ink");
    let scrim = field("scrim");
    assert!(video.contains(&format!("const val SCRIM_ALPHA = {scrim}f")), "the scrim");
    for file in ["VideoControls.kt", "Gallery.kt"] {
        let text = read(&format!("../../../runtime/android/so/oxy/bloom/ui/{file}"));
        for literal in ["Color(0f, 0f, 0f", "Color.White", "Color.Black"] {
            assert!(!text.contains(literal), "{file} draws {literal}: use MediaTokens");
        }
    }
}
