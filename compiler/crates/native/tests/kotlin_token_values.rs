//! A token held as a value on Kotlin: returned from a function, chosen by a ternary or held in a `let`, it is the runtime's same constant
//! as the token written as an argument. Bloom names some tokens the Swift way (`.xxs` is the spec's "2xs", `.xxl` "2xl"); the Kotlin
//! runtime names them by the spec (`Corner._2xs`). A token returned from a function was written as it is named (`Corner.xxs`), which
//! no runtime class has: QRCodeView's dots style (its finders' corner rung, chosen by a function) failed every Android app that
//! draws a QR.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-token-values-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Tokens");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Tokens\",\n  platforms: [.android(26)],\n  targets: [.module(\"Tokens\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Tokens.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, source: &str) -> String {
    emit_for(tag, source, false)
}

fn emit_for(tag: &str, source: &str, swift: bool) -> String {
    let root = package(tag, source);
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) =
        if swift { bloom_native::swift::emit_all(&app) } else { bloom_native::kotlin::emit_all(&app) };
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

const PROBE: &str = r#"func rung(_ r: Double) -> Corner {
  if r < 3.0 { return .xxs }
  if r < 30.0 { return .xxl }
  return .xxxl
}

func room(_ wide: Bool) -> Space { wide ? .xxl : .xs }

public struct Probe: View {
  let r: Double
  var body: some View {
    let held: Corner = .xxs
    VStack {
      VStack {}.corner(rung(r))
      VStack {}.corner(held)
    }
    .spacing(room(r > 1.0))
  }
}
"#;

/// A corner rung returned from a function, a ternary's and a `let`'s, and a space token returned from one: the runtime's constants.
#[test]
fn a_token_returned_chosen_or_held_is_the_runtime_constant() {
    let text = emit("corner", PROBE);
    for written in ["Corner.xxs", "Corner.xxl", "Corner.xxxl", "Space.xxl"] {
        assert!(
            !text.contains(&format!("{written}\n")) && !text.contains(&format!("{written} ")),
            "`{written}` is no runtime constant: {text}"
        );
    }
    assert!(text.contains("return Corner._2xs"), "{text}");
    assert!(text.contains("return Corner._2xl"), "{text}");
    assert!(text.contains("return Corner._3xl"), "{text}");
    assert!(text.contains("Space._2xl"), "{text}");
    assert!(text.contains("= Corner._2xs"), "{text}");
}

/// SwiftUI's token enums carry the Swift names (`Corner.xxs = "2xs"`), so the same values are written as Bloom names them there.
#[test]
fn swiftui_writes_the_same_tokens_by_their_swift_names() {
    let text = emit_for("swift", PROBE, true);
    assert!(text.contains(".xxs"), "{text}");
    assert!(!text.contains("._2xs"), "{text}");
}
