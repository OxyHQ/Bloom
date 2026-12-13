//! `.textBoxTrim(.cap)`: a one-line label's box from its capitals' top to its baseline, so the padding round it spaces the glyphs
//! evenly (CSS's `text-box: trim-both cap alphabetic`). Compose trims the measured text to the face's cap height
//! (`textBoxTrim = TextBoxTrim.cap`); SwiftUI does the same with the font's `capHeight` (`.textBoxTrim(.cap)`).

fn emit(source: &str, platform: &str) -> (String, Vec<String>) {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-trim-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Badge");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!(
            "let package = Package(\n  name: \"Badge\",\n  platforms: [{platform}],\n  targets: [.module(\"Badge\")]\n)\n"
        ),
    )
    .expect("manifest");
    std::fs::write(module.join("Badge.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = if platform.starts_with(".android") {
        bloom_native::kotlin::emit_all(&program)
    } else {
        bloom_native::swift::emit_all(&program)
    };
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

const BADGE: &str = "public struct Badge: View {\n  public var body: some View {\n    Text(\"18+\").font(.xs).textBoxTrim(.cap).padding(.xs)\n  }\n}\n";

#[test]
fn compose_trims_a_texts_box_to_its_cap_height() {
    let (text, problems) = emit(BADGE, ".android(26)");
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("textBoxTrim = TextBoxTrim.cap"), "{text}");
}

#[test]
fn swiftui_trims_a_texts_box_to_its_cap_height() {
    let (text, problems) = emit(BADGE, ".iOS(17)");
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains(".textBoxTrim(.cap)"), "{text}");
}
