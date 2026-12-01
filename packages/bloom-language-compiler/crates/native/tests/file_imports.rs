//! The kotlin-compose backend's imports: a Kotlin file imports the packages of the modules its
//! Bloom file imports, not every module of the package.

/// A file imports the Kotlin packages of the modules it imports, not every module's: two modules
/// that each declare `renderURL` (Mention's FeedIsland and MentionPost) never meet in a file that
/// imports only one of them, where Kotlin's star imports made the call ambiguous.
#[test]
fn a_file_imports_only_the_modules_it_imports() {
    let root = std::env::temp_dir().join(format!("bloom-native-file-imports-{}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Imports\",\n  platforms: [.android(26)],\n  targets: [.module(\"Feed\"), .module(\"Post\"), .module(\"Host\", dependencies: [\"Feed\", \"Post\"])]\n)\n",
        ),
        (
            "Sources/Feed/Feed.bloom",
            "public func renderURL(_ ref: String) -> String {\n  \"feed/\\(ref)\"\n}\n",
        ),
        (
            "Sources/Post/Post.bloom",
            "public func renderURL(_ ref: String) -> String {\n  \"post/\\(ref)\"\n}\n",
        ),
        (
            "Sources/Host/Rows.bloom",
            "import Feed\n\npublic func avatar() -> String {\n  renderURL(\"a\")\n}\n",
        ),
        (
            "Sources/Host/Items.bloom",
            "import Post\n\npublic func picture() -> String {\n  renderURL(\"b\")\n}\n",
        ),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let file = |stem: &str| {
        files
            .iter()
            .find(|f| f.path.file_stem().is_some_and(|s| s == stem))
            .map(|f| f.text.clone())
            .unwrap_or_else(|| panic!("no {stem}.kt"))
    };
    let rows = file("Rows");
    assert!(rows.contains("import bloom.imports.feed.*"), "{rows}");
    assert!(!rows.contains("import bloom.imports.post.*"), "{rows}");
    let items = file("Items");
    assert!(items.contains("import bloom.imports.post.*"), "{items}");
    assert!(!items.contains("import bloom.imports.feed.*"), "{items}");
}
