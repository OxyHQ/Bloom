//! `Segmented($value, Option(a, "A")…)` on the Kotlin backend: the runtime's `Segmented`, each option a composable of it, its
//! size a `ControlSize` and its style a `SegmentedStyle`.
fn emit(source: &str) -> (String, Vec<String>) {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-segmented-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Shell");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Shell\",\n  platforms: [.android(26)],\n  targets: [.module(\"Shell\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Shell.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

#[test]
fn a_segmented_control_is_the_runtimes_with_its_options() {
    let (text, problems) = emit(
        "public struct Shell: View {\n  @State var annual = false\n  public var body: some View {\n    Segmented($annual, Option(false, \"Monthly\"), Option(true, \"Annual\")).size(.sm).style(.plain)\n  }\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("Segmented(Binding({ annual }, { annual = it }), {"), "{text}");
    assert!(text.contains("Option(true, \"Annual\")"), "{text}");
    assert!(text.contains("size = ControlSize.sm, style = SegmentedStyle.plain"), "{text}");
}

#[test]
fn a_segmented_control_that_switches_what_is_below_it_is_announced_as_tabs() {
    let (text, problems) = emit(
        "public struct Shell: View {\n  @State var tab = \"posts\"\n  public var body: some View {\n    Segmented($tab) {\n      Option(\"posts\", \"Posts\")\n      Option(\"media\", \"Media\")\n    }\n    .tabs()\n  }\n}\n",
    );
    // The runtime's `Segmented` takes `tabs`: written, never reported as unsupported.
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("tabs = true"), "{text}");
}
