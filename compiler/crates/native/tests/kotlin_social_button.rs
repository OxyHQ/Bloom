//! `SocialButton("oxy")` on Kotlin: the runtime's `SocialButton` (`SocialButton.kt`), its provider, title, style, size, intent and
//! the flags as its parameters.

fn emitted(source: &str) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-social-button-{}", std::process::id()));
    let module = root.join("Sources/Rows");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rows\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rows\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Row.bloom"), source).expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.iter().map(|p| p.message.clone()).collect())
}

#[test]
fn a_social_button_is_the_runtimes() {
    let (text, problems) = emitted(
        "public struct Row: View {\n  public var body: some View {\n    VStack {\n      SocialButton(\"oxy\").style(.colorful).intent(.signIn).onPress { print(\"in\") }\n      SocialButton(\"google\", \"Use Google\").style(.white).size(.sm).fullWidth()\n      SocialButton(\"oxy\").iconOnly()\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("SocialButton(\"oxy\""), "{text}");
    assert!(text.contains("style = SocialButtonStyle.colorful"), "{text}");
    assert!(text.contains("intent = SocialIntent.signIn"), "{text}");
    assert!(text.contains("SocialButton(\"google\", \"Use Google\""), "{text}");
    assert!(text.contains("size = ControlSize.sm"), "{text}");
    assert!(text.contains("fullWidth = true"), "{text}");
    assert!(text.contains("iconOnly = true"), "{text}");
}
