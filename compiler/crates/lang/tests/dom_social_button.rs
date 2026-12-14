//! `SocialButton("oxy")` on the DOM (was B0960): the runtime's `SocialButton`, its own modifiers (`m$style`, `m$size`, `m$intent`,
//! `m$iconOnly`, `m$fullWidth`) and every view's.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MANIFEST: &str = "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Social\"),\n  ]\n)\n";

#[test]
fn a_social_button_is_the_runtimes() {
    let source = "public struct Sample: View {\n  public var body: some View {\n    VStack {\n      SocialButton(\"oxy\").style(.colorful).intent(.signIn).onPress { }\n      SocialButton(\"google\", \"Use Google\").style(.white).size(.sm).fullWidth()\n      SocialButton(\"oxy\").iconOnly()\n    }\n  }\n}\n";
    let root: PathBuf = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-social-button");
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST), ("Sources/Social/View.bloom", source)] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let path = root.join("Sources/Social/View.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(
        out.code.contains("m$intent(m$style(SocialButton(\"oxy\"), \"colorful\"), \"signIn\")"),
        "{}",
        out.code
    );
    assert!(out.code.contains("SocialButton(\"google\", \"Use Google\")"), "{}", out.code);
    assert!(out.code.contains("m$iconOnly(SocialButton(\"oxy\"))"), "{}", out.code);
}
