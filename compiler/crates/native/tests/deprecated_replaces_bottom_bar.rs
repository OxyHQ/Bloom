//! The deprecated `.replacesBottomBar(…)` on Kotlin and SwiftUI: the lang crate lowers it before checking (`deprecated_chains.rs`), so
//! each native emitter writes, for every shape of it, what it writes for the new form (`docs/toolbar-contract.md` §10).

/// The views of the shapes: a screen's own bar with no argument, with `false`, with a value, written as a builder; no own bar with no
/// argument, with `false`, with a value.
fn views(old: bool) -> String {
    let shapes: [(&str, &str); 7] = [
        (
            r#"Text("compose").bottomToolbar(Text("Publish")).replacesBottomBar()"#,
            r#"Text("compose").bottomToolbar(Text("Publish"))"#,
        ),
        (
            r#"Text("chat").bottomToolbar(Text("composer"), { placement: "overlay" }).replacesBottomBar(false)"#,
            r#"Text("chat").bottomToolbar(Text("composer"), { placement: "overlay", tabs: true })"#,
        ),
        (
            r#"Text("feed").bottomToolbar(Text("Sign in"), { placement: "overlay", foot: "bleed" }).replacesBottomBar(!signedIn)"#,
            r#"Text("feed").bottomToolbar(Text("Sign in"), { placement: "overlay", foot: "bleed", tabs: !(!signedIn) })"#,
        ),
        (
            r#"Text("draft").bottomToolbar { Text("composer") }.replacesBottomBar(false)"#,
            r#"Text("draft").bottomToolbar(Group { Text("composer") }, { tabs: true })"#,
        ),
        (r#"Text("camera").replacesBottomBar()"#, r#"Text("camera").bottomToolbar(.hidden)"#),
        (r#"Text("page").replacesBottomBar(false)"#, r#"Text("page")"#),
        (
            r#"Text("reel").replacesBottomBar(signedIn)"#,
            r#"Text("reel").bottomToolbar(signedIn ? .hidden : .tabs)"#,
        ),
    ];
    shapes
        .iter()
        .enumerate()
        .map(|(i, (deprecated, current))| {
            let chain = if old { deprecated } else { current };
            format!("public struct Shape{i}: View {{\n  let signedIn: Bool\n\n  var body: some View {{\n    {chain}\n  }}\n}}\n\n")
        })
        .collect()
}

/// The Kotlin and the Swift `views(old)` compile to, each emitted file's text in order.
fn emitted(old: bool) -> (String, String) {
    let root = std::env::temp_dir().join(format!(
        "bloom-native-replaces-bottom-bar-{}-{}",
        if old { "old" } else { "new" },
        std::process::id()
    ));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Shapes");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Shapes\",\n  platforms: [.android(26), .iOS(17)],\n  targets: [.module(\"Shapes\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Shapes.bloom"), views(old)).expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (kotlin, kotlin_problems) = bloom_native::kotlin::emit_all(&app);
    let (swift, swift_problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(
        kotlin_problems.is_empty(),
        "{:?}",
        kotlin_problems.iter().map(|p| &p.message).collect::<Vec<_>>()
    );
    assert!(swift_problems.is_empty(), "{:?}", swift_problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text = |files: Vec<bloom_native::Emitted>| files.iter().map(|f| f.text.clone()).collect::<String>();
    (text(kotlin), text(swift))
}

#[test]
fn each_native_emitter_writes_the_deprecated_chain_as_its_new_form() {
    let (kotlin_old, swift_old) = emitted(true);
    let (kotlin_new, swift_new) = emitted(false);
    assert!(!kotlin_new.contains("replacesBottomBar") && !swift_new.contains("replacesBottomBar"));
    assert_eq!(kotlin_old, kotlin_new);
    assert_eq!(swift_old, swift_new);
    // The new forms reach the runtimes: the tabs kept under a bar, a mode for the stack's toolbar.
    assert!(kotlin_new.contains("bottomToolbarTabs = true"), "{kotlin_new}");
    assert!(kotlin_new.contains("bottomToolbarMode = "), "{kotlin_new}");
    assert!(swift_new.contains(".bloomBottomToolbar("), "{swift_new}");
    assert!(swift_new.contains("tabs: true"), "{swift_new}");
}
