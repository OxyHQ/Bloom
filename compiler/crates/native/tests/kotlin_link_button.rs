//! Links on the Kotlin backend: `Button(…).link(href)` and `Text(…).link(href)` reach the runtime's `link` (a tap opens it
//! with the platform's opener; a plain button is Bloom's link action, as `.linkTone`), and a button given more than one view
//! lays them side by side in one content (`ButtonRow`), as its trailing builder's.

fn emit(source: &str) -> (String, Vec<String>) {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-link-button-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Profile");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Profile\",\n  platforms: [.android(26)],\n  targets: [.module(\"Profile\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Profile.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

#[test]
fn a_website_button_is_one_row_of_its_views_and_opens_its_link() {
    let (text, problems) = emit(
        "public struct Website: View {\n  let site: String\n  public var body: some View {\n    VStack {\n      Button(Icon(.link), Text(site)).style(.plain).linkTone(.primary).size(.sm).link(site)\n      Text(site).link(site)\n    }\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("Button(content = { ButtonRow {\n"), "{text}");
    assert!(
        text.contains(
            "style = ButtonStyle.plain, linkTone = LinkTone.primary, size = ControlSize.sm, link = site)"
        ),
        "{text}"
    );
    assert!(text.contains("Text(site, link = site)"), "{text}");
}

#[test]
fn a_button_of_one_view_keeps_its_content() {
    let (text, problems) = emit(
        "public struct Website: View {\n  public var body: some View {\n    Button(Text(\"Open\")).link(\"https://oxy.so\")\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(!text.contains("ButtonRow"), "{text}");
    assert!(text.contains("link = \"https://oxy.so\""), "{text}");
}
