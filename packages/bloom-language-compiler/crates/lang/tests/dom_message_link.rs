//! The message library's public source must compile in the same form a consumer installs.
use bloom_lang::{Options, Platform, Renderer, compile};
use std::{fs, path::Path};

#[test]
fn message_link_emits_its_cover_ratio_and_label_traits() {
    let asset = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../../src/message-media/bloom");
    // The compiler installs its standard library beside Package.bloom. Exercise the published
    // files in a consumer directory so the test never writes into the source package.
    let consumer = std::env::temp_dir().join(format!("bloom-message-link-{}", std::process::id()));
    let module = Path::new("Sources/MessageMedia");
    fs::create_dir_all(consumer.join(module)).unwrap();
    fs::copy(asset.join("Package.bloom"), consumer.join("Package.bloom")).unwrap();
    let file = module.join("MessageLinkContent.bloom");
    let path = consumer.join(&file);
    fs::copy(asset.join(file), &path).unwrap();
    let source = fs::read_to_string(&path).unwrap();
    let options = Options { renderer: Renderer::Dom, platform: Some(Platform::Web), ..Options::default() };
    let output = compile(&source, &path.to_string_lossy(), &options);
    fs::remove_dir_all(consumer).unwrap();
    assert!(output.diagnostics.is_empty(), "{:?}", output.diagnostics);
    let js = output.code;
    for modifier in ["aspectRatio", "tracking", "textCase", "lines"] {
        assert!(js.contains(&format!("m${modifier}(")), "{modifier}: {js}");
    }
}
