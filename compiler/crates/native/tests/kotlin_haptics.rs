//! `.haptics(enabled)` on the Kotlin backend: an environment value for what is inside a view. The
//! device does not vibrate in it (`BloomHaptics`), and every place the runtime vibrates asks for it.

use std::path::PathBuf;

fn emit_for(target: bloom_native::Target, source: &str) -> String {
    let root = std::env::temp_dir().join(format!("bloom-native-haptics-{target:?}-{}", std::process::id()));
    let module = root.join("Sources/Quiet");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Quiet\",\n  platforms: [.android(26), .iOS(17)],\n  targets: [.module(\"Quiet\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Quiet.bloom"), source).expect("source");
    let app = bloom_native::load_modules_for_target(&root, &[], None, target)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let files = bloom_native::emit(&app, target)
        .unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let _ = std::fs::remove_dir_all(&root);
    files.iter().map(|f| f.text.clone()).collect()
}

const SOURCE: &str = "public struct Settings: View {\n  let haptics: Bool\n  public var body: some View {\n    VStack {\n      Button(\"a\").onPress { }\n      VStack { Button(\"b\").onPress { } }.haptics(true)\n    }\n    .haptics(haptics)\n  }\n}\n";

/// A value of the app (the person's setting, read from its storage) or a literal, around the view.
#[test]
fn the_view_is_drawn_in_a_haptics_scope() {
    let text = emit_for(bloom_native::Target::KotlinCompose, SOURCE);
    assert!(text.contains("BloomHaptics(haptics) {"), "{text}");
    assert!(text.contains("BloomHaptics(true) {"), "a view inside says otherwise: {text}");
    assert!(!text.contains("haptics = "), "no parameter the runtime lacks: {text}");
}

#[test]
fn swiftui_sets_the_environment_value_it_already_reads() {
    let text = emit_for(bloom_native::Target::SwiftUI, SOURCE);
    assert!(text.contains(".bloomHaptics(haptics)") && text.contains(".bloomHaptics(true)"), "{text}");
}

fn runtime(file: &str) -> String {
    let path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// The runtime vibrates in the material only (`material_gate`): each of its vibrations is behind the
/// scope, so a view that turns haptics off silences the long press, the selection tick and the press.
#[test]
fn every_vibration_of_the_material_asks_the_scope() {
    let material = runtime("Material.kt");
    assert!(material.contains("val LocalHapticsEnabled"), "{material}");
    assert!(material.contains("fun BloomHaptics(enabled: Boolean"), "{material}");
    for needle in ["performHapticFeedback(", "GlassFeedback.tick("] {
        for (n, line) in material.lines().enumerate().filter(|(_, l)| {
            l.contains(needle) && !l.trim_start().starts_with("//") && !l.trim_start().starts_with("import")
        }) {
            assert!(
                line.contains("vibrates") || line.contains("if (vibrates)"),
                "Material.kt:{}: `{}` is not behind the scope",
                n + 1,
                line.trim()
            );
        }
    }
}
