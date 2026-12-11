//! BloomUI's `SettingsTextField` (`ui/Sources/SettingsDialog/SettingsTextField.bloom`) on the DOM: Bloom's small `TextField` over a
//! draft, its focus followed to commit when the caret leaves, with no B0960 and nothing out of flow.

use std::path::Path;

use bloom_lang::{Options, compile};

const FILE: &str =
    concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources/SettingsDialog/SettingsTextField.bloom");

#[test]
fn the_settings_text_field_is_bloom_s_text_field_on_the_dom() {
    let source = std::fs::read_to_string(FILE).unwrap();
    let path = Path::new(FILE).to_string_lossy().to_string();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(&source, &path, &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for part in ["export function SettingsTextField(", "TextField([", "m$focused(", "m$onSubmit(", "m$size("]
    {
        assert!(out.code.contains(part), "{part}: {}", out.code);
    }
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
        assert!(!out.code.contains(out_of_flow), "{out_of_flow}: {}", out.code);
    }
}
