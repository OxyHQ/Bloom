//! The message library's public source must compile in the same form a consumer installs.
use bloom_lang::{Options, Platform, Renderer, compile};
use std::path::Path;

#[test]
fn message_link_emits_its_cover_ratio_and_label_traits() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../../src/message-media/bloom/Sources/MessageMedia/MessageLinkContent.bloom")
        .canonicalize()
        .unwrap();
    let source = std::fs::read_to_string(&path).unwrap();
    let options = Options { renderer: Renderer::Dom, platform: Some(Platform::Web), ..Options::default() };
    let output = compile(&source, &path.to_string_lossy(), &options);
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics);
    let js = output.code;
    for modifier in ["aspectRatio", "tracking", "textCase", "lines"] {
        assert!(js.contains(&format!("m${modifier}(")), "{modifier}: {js}");
    }
}
