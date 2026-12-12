//! BloomUI's `ComposerPanel` (`ui/Sources/ComposerPanel`) on the DOM: the prompt in Bloom's `TextEditor` (Return sends through
//! `.onKeyCommand`), the model chip as Bloom's `Menu` of provider sections, send and stop as Bloom's `Button`s; no B0960, and nothing
//! out of flow.

use std::path::Path;

use bloom_lang::{Options, compile};

const FILE: &str =
    concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources/ComposerPanel/ComposerPanel.bloom");

#[test]
fn the_composer_panel_is_bloom_s_editor_menu_and_buttons_on_the_dom() {
    let source = std::fs::read_to_string(FILE).unwrap();
    let path = Path::new(FILE).to_string_lossy().to_string();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(&source, &path, &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for part in [
        "export function ComposerPanel(",
        "TextEditor(",
        "m$autoResize(",
        "m$onKeyCommand(",
        "Menu(",
        "Section(",
        "m$checked(",
    ] {
        assert!(out.code.contains(part), "{part}: {}", out.code);
    }
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
        assert!(!out.code.contains(out_of_flow), "{out_of_flow}: {}", out.code);
    }
}
