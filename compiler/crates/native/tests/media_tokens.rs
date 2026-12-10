//! The media's canvas, ink and scrim (`spec.glass.media`, ADR 0015) are one set of numbers: Android's `MediaTokens` reads the generated
//! `GlassTokens` (written from the spec, as the web's `--media-*` are), and the video controls and the media viewer draw no other black or
//! white.

fn read(path: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

#[test]
fn android_draws_the_media_with_the_specs_numbers() {
    let tokens = read("../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassTokens.generated.kt");
    for name in ["MediaCanvas", "MediaInk", "MediaScrimAlpha"] {
        assert!(tokens.contains(&format!("const val {name} = ")), "GlassTokens.{name}");
    }
    let video = read("../../../runtime/android/so/oxy/bloom/ui/VideoControls.kt");
    for name in ["GlassTokens.MediaCanvas", "GlassTokens.MediaInk", "GlassTokens.MediaScrimAlpha"] {
        assert!(video.contains(name), "MediaTokens reads {name}");
    }
    for file in ["VideoControls.kt", "Gallery.kt"] {
        let text = read(&format!("../../../runtime/android/so/oxy/bloom/ui/{file}"));
        for literal in ["Color(0f, 0f, 0f", "Color.White", "Color.Black"] {
            assert!(!text.contains(literal), "{file} draws {literal}: use MediaTokens");
        }
    }
}
