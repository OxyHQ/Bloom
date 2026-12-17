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

/// Every Kotlin file of the runtime.
fn runtime_sources() -> Vec<(String, String)> {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android");
    let mut out = Vec::new();
    let mut dirs = vec![root.clone()];
    while let Some(dir) = dirs.pop() {
        for entry in std::fs::read_dir(&dir).expect("runtime dir").flatten() {
            let path = entry.path();
            if path.is_dir() {
                dirs.push(path);
            } else if path.extension().is_some_and(|e| e == "kt") {
                let text = std::fs::read_to_string(&path).expect("kotlin source");
                out.push((path.strip_prefix(&root).unwrap().display().to_string(), text));
            }
        }
    }
    out
}

/// A long press vibrated twice: Compose's `combinedClickable` gives its own long-press haptic, and Bloom's `tick()` gave another;
/// and Compose's did not ask `.haptics(false)`. Every `combinedClickable` of the runtime turns Compose's off, so the one vibration is
/// Bloom's, behind the scope.
#[test]
fn a_long_press_vibrates_once_and_only_through_the_scope() {
    let mut calls = 0;
    for (file, text) in runtime_sources() {
        for (at, _) in text.match_indices("combinedClickable(") {
            if text[..at].ends_with("fun Modifier.")
                || text[..at].trim_end().ends_with("import androidx.compose.foundation.")
            {
                continue;
            }
            calls += 1;
            let call = &text[at..text[at..].find(") {").map_or(text.len(), |e| at + e)];
            assert!(
                call.contains("hapticFeedbackEnabled = false"),
                "{file}: a combinedClickable keeps Compose's own haptic: {call}"
            );
        }
    }
    assert!(calls >= 2, "the runtime's long presses go through combinedClickable");
}

/// `PressAnchor` was written on every press and read nowhere: it is gone.
#[test]
fn no_press_records_bounds_nothing_reads() {
    for (file, text) in runtime_sources() {
        assert!(!text.contains("PressAnchor"), "{file}");
    }
}

/// The person's kept choice (`HapticsPreference`, `Haptics.isAvailable`) compiles into an Android app that names it: the standard
/// library's `Haptics` module with its store (`Storage`), and the platform's answer from the runtime's externs.
#[test]
fn the_kept_haptics_preference_compiles_for_android() {
    let root = std::env::temp_dir().join(format!("bloom-native-haptics-preference-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Quiet\",\n  platforms: [.android(26)],\n  targets: [.module(\"Quiet\")]\n)\n",
        ),
        (
            "Sources/Quiet/Row.bloom",
            "public struct Row: View {\n  private let haptics = HapticsPreference.shared\n  public var body: some View {\n    Toggle(Binding(get: haptics.enabled, set: { on in haptics.setEnabled(on) })).disabled(!Haptics.isAvailable)\n  }\n}\n",
        ),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load_with_std(&root, &["Haptics"])
        .unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("class HapticsPreference"), "{text}");
    assert!(text.contains("\"bloom.haptics\""), "{text}");
    assert!(text.contains("hapticsHardware()"), "{text}");
    let externs = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/std/HapticsExterns.kt");
    let externs = std::fs::read_to_string(externs).expect("externs");
    assert!(externs.contains("internal fun hapticsHardware(): Boolean = true"), "{externs}");
}
