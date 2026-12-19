//! `Avatar(…).verified()` and `TextField(…).suffix("%")` on the Kotlin backend: the Compose runtime takes both, so a listing's host
//! card draws Bloom's verified mark and a calculator's percent field its unit on Android, as the DOM does (`.bl-avatar-verified`,
//! `.bl-tf-affix.bl-tf-end`). Before, the backend reported "the runtime's `Avatar` takes no `verified`" and drew neither.

use std::path::PathBuf;

fn emit_kotlin(source: &str) -> String {
    let root = std::env::temp_dir().join(format!("bloom-native-verified-suffix-{}", std::process::id()));
    let module = root.join("Sources/Card");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Card\",\n  platforms: [.android(26)],\n  targets: [.module(\"Card\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Card.bloom"), source).expect("source");
    let app = bloom_native::load_modules_for_target(&root, &[], None, bloom_native::Target::KotlinCompose)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let files = bloom_native::emit(&app, bloom_native::Target::KotlinCompose)
        .unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let _ = std::fs::remove_dir_all(&root);
    files.iter().map(|f| f.text.clone()).collect()
}

fn runtime(file: &str) -> String {
    let path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

#[test]
fn the_compose_runtime_takes_avatar_verified_and_field_suffix() {
    let avatar = bloom_native::android::runtime_params_of("Avatar").expect("Avatar's parameters");
    assert!(avatar.contains("verified"), "{avatar:?}");
    let field = bloom_native::android::runtime_params_of("TextField").expect("TextField's parameters");
    assert!(field.contains("suffix"), "{field:?}");
}

#[test]
fn the_backend_passes_them_to_the_runtime() {
    let text = emit_kotlin(
        "public struct Card: View {\n  @State private var rate = \"3.5\"\n  public var body: some View {\n    VStack {\n      Avatar(\"\", { name: \"Marta\" }).verified(true)\n      TextField($rate, \"Rate\").suffix(\"%\")\n    }\n  }\n}\n",
    );
    assert!(text.contains("verified = true"), "{text}");
    assert!(text.contains("suffix = \"%\""), "{text}");
}

#[test]
fn the_verified_mark_and_the_suffix_are_drawn_as_the_doms() {
    let views = runtime("Views.kt");
    assert!(views.contains("Icon(Icons.verified, AVATAR_VERIFIED_GLYPH, Colors.primary)"), "{views}");
    assert!(views.contains("internal val AVATAR_VERIFIED_GLYPH = 14.dp"));
    let inputs = runtime("Inputs.kt");
    assert!(inputs.contains("if (!suffix.isNullOrEmpty()) {"), "{inputs}");
}
