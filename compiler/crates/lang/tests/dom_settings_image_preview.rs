//! BloomUI's `SettingsImagePreview` (`ui/Sources/SettingsDialog/SettingsImagePreview.bloom`) on the DOM: one box at the row avatar's
//! height and the given aspect ratio, the image cropped to fill it or the image glyph, with no B0960 and nothing out of flow.

use std::path::Path;

use bloom_lang::{Options, compile};

const FILE: &str =
    concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources/SettingsDialog/SettingsImagePreview.bloom");

#[test]
fn the_settings_image_preview_is_one_box_in_flow_on_the_dom() {
    let source = std::fs::read_to_string(FILE).unwrap();
    let path = Path::new(FILE).to_string_lossy().to_string();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(&source, &path, &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for part in [
        "export function SettingsImagePreview(",
        "export function settingsImagePreviewSource(",
        "m$aspectRatio(",
        "m$contentFit(",
    ] {
        assert!(out.code.contains(part), "{part}: {}", out.code);
    }
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin", "m$shadow"] {
        assert!(!out.code.contains(out_of_flow), "{out_of_flow}: {}", out.code);
    }
}
