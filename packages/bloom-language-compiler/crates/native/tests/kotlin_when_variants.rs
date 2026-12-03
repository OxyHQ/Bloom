//! `.when(condition) { v in v… }` variants and `.aspectRatio(n)` on the Kotlin backend.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-when-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Variants");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Variants\",\n  platforms: [.android(26)],\n  targets: [.module(\"Variants\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Variants.bloom"), source).expect("source");
    root
}

/// The emitted Kotlin, and the constructs reported as not covered.
fn emit(tag: &str, body: &str) -> (String, Vec<String>) {
    let source = format!(
        "public struct Probe: View {{\n  let on: Bool\n  let n: Int\n  var body: some View {{\n    {body}\n  }}\n}}\n"
    );
    let root = package(tag, &source);
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

fn clean(tag: &str, body: &str) -> String {
    let (text, problems) = emit(tag, body);
    assert!(problems.is_empty(), "{problems:?}");
    assert!(!text.contains("when ="), "a variant is never an argument named `when`: {text}");
    text
}

/// ContentSkeleton's use: a `native` (or `android`) variant's modifiers are the view's own on
/// Android, in their place in the chain; a `web` or `ios` one is dropped.
#[test]
fn a_platform_variant_is_settled_at_compile_time() {
    let text = clean("native", "Text(\"a\").aspectRatio(3).when(.native) { v in v.aspectRatio(2) }");
    assert!(text.contains(".bloomAspectRatio(2.0).bloomAspectRatio(3.0)"), "{text}");
    let text = clean("android", "Text(\"a\").when(\"android\", { v in v.aspectRatio(2) })");
    assert!(text.contains("bloomAspectRatio(2.0)"), "{text}");
    for platform in ["web", "ios"] {
        let text = clean(platform, &format!("Text(\"a\").when(.{platform}) {{ v in v.aspectRatio(2) }}"));
        assert!(!text.contains("bloomAspectRatio"), "{text}");
    }
}

/// A `Bool` of the app's: the variant's layout (paint is reported) while it holds.
#[test]
fn a_bool_variant_applies_while_it_holds() {
    let text = clean("bool", "Text(\"a\").when(on) { v in v.aspectRatio(2) }");
    assert!(text.contains(".then(if (on) Modifier.bloomAspectRatio(2.0) else Modifier)"), "{text}");
}

/// A condition the view settles as it renders (`.pressed`) has no runtime yet: reported, not
/// emitted as Kotlin that does not compile.
#[test]
fn a_render_time_condition_is_reported() {
    let (_, problems) = emit("pressed", "Text(\"a\").when(.pressed, { v in v.aspectRatio(2) })");
    assert!(problems.iter().any(|p| p.contains("`.when(\"pressed\")`")), "{problems:?}");
}

/// The checker does not yet type a variant's `v`, so `v.frame(minHeight: "384")` keeps `"384"` a
/// plain string, which the runtime would read as no length: reported until it does.
#[test]
fn an_untyped_token_in_a_variant_is_reported() {
    let (_, problems) = emit("untyped", "Text(\"a\").when(.native) { v in v.frame(minHeight: \"384\") }");
    assert!(problems.iter().any(|p| p.contains("a token in a `.when(…)` variant")), "{problems:?}");
}

/// `.aspectRatio(1)`: the runtime's ratio is a `Double`, so a whole number is written as one and
/// an `Int` converted.
#[test]
fn an_aspect_ratio_is_a_double() {
    let text = clean(
        "ratio",
        "VStack { Text(\"a\").aspectRatio(1)\n Text(\"b\").aspectRatio(n)\n Text(\"c\").aspectRatio(1.5) }",
    );
    assert!(text.contains("bloomAspectRatio(1.0)"), "{text}");
    assert!(text.contains("bloomAspectRatio((n).toDouble())"), "{text}");
    assert!(text.contains("bloomAspectRatio(1.5)"), "{text}");
}
