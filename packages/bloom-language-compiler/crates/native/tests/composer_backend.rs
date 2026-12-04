use std::path::Path;

#[test]
fn standalone_composer_calls_the_shared_compiled_view_on_each_platform() {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../test/packages/message-composer");
    let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join("standalone-composer");
    std::fs::create_dir_all(path.join("Sources/Screen")).unwrap();
    for rel in ["Package.bloom", "Sources/Screen/Screen.bloom"] {
        std::fs::copy(fixture.join(rel), path.join(rel)).unwrap();
    }
    let program = bloom_native::load(&path).unwrap_or_else(|p| panic!("{}", p[0].message));
    for target in [bloom_native::Target::KotlinCompose, bloom_native::Target::SwiftUI] {
        let files = bloom_native::emit(&program, target).unwrap_or_else(|p| panic!("{p:?}"));
        let src = files.iter().map(|f| f.text.as_str()).collect::<String>();
        assert_eq!(src.matches("PortableComposer(").count(), 4, "{src}");
        for value in ["\"pill\"", "\"chat\"", "maxLines", "onSubmit", "grow"] {
            assert!(src.contains(value), "{value} missing in {src}");
        }
        let separator = if matches!(target, bloom_native::Target::KotlinCompose) { " = " } else { ": " };
        for option in ["true", "false", "grow"] {
            assert!(src.contains(&format!("expandOnFocus{separator}{option}")), "{src}");
        }
        assert!(!src.contains("ComposerLayout."), "a string layout was emitted as a Kotlin enum");
    }
}
