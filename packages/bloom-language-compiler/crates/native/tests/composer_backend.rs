use std::path::Path;

#[test]
fn standalone_composer_is_diagnosed_before_writing_unusable_code() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../test/packages/message-composer");
    let program = bloom_native::load(&path).unwrap_or_else(|p| panic!("{}", p[0].message));
    for target in [bloom_native::Target::KotlinCompose, bloom_native::Target::SwiftUI] {
        let problems = bloom_native::emit(&program, target).expect_err("the complete host is not available");
        assert!(problems.iter().any(|p| p.message.contains("the `Composer` node")), "{problems:?}");
    }
}
