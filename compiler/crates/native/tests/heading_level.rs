//! `.headingLevel(2)` on any view: a heading for the screen reader and nothing drawn, as the web's `role="heading"`
//! with its `aria-level`. Compose has no level (`semantics { heading() }`); SwiftUI has one (`.accessibilityHeading(.h2)`).

fn emit(source: &str, platform: &str) -> (String, Vec<String>) {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-heading-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Shell");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!(
            "let package = Package(\n  name: \"Shell\",\n  platforms: [{platform}],\n  targets: [.module(\"Shell\")]\n)\n"
        ),
    )
    .expect("manifest");
    std::fs::write(module.join("Shell.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = if platform.starts_with(".android") {
        bloom_native::kotlin::emit_all(&program)
    } else {
        bloom_native::swift::emit_all(&program)
    };
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

const TEXT_HEADING: &str = "public struct Shell: View {\n  public var body: some View {\n    VStack {\n      Text(\"Clips\").weight(.bold).headingLevel(2)\n    }\n  }\n}\n";

#[test]
fn compose_reads_a_texts_heading_level_as_a_heading() {
    let (text, problems) = emit(TEXT_HEADING, ".android(26)");
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains(".bloomRole(AccessibilityRole.header)"), "{text}");
}

#[test]
fn swiftui_reads_a_texts_heading_level_as_that_heading() {
    let (text, problems) = emit(TEXT_HEADING, ".iOS(17)");
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains(".bloomHeadingLevel(2)"), "{text}");
}

const TOOLBAR_HEADING: &str = "public struct Shell: View {\n  public var body: some View {\n    Text(\"x\").topToolbar(TopToolbar(\"Inbox\").headingLevel(2))\n  }\n}\n";

/// A top toolbar's title is a heading for TalkBack, which has no levels: the level reaches `TopToolbar`, whose `none` takes the
/// heading off (the web's `.headingLevel(none)`); the emitter wrote nothing for it.
#[test]
fn compose_gives_a_top_toolbars_heading_level_to_its_title() {
    let (text, problems) = emit(TOOLBAR_HEADING, ".android(26)");
    assert!(problems.is_empty(), "{problems:?}");
    let bar = text.find("TopToolbar(").unwrap_or_else(|| panic!("the top toolbar: {text}"));
    assert!(text[bar..].contains("headingLevel = 2"), "{text}");
}
