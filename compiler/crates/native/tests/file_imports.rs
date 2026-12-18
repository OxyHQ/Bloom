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

/// A name one imported module declares `public` and another imported module keeps to itself (Orbit's RiskKit `public func
/// decisionTone` and Payments' own `func decisionTone`, both imported by Risk's RiskParts): Bloom sees only the public one,
/// Kotlin's two star imports both, which kotlinc called ambiguous (OxyHQ/Peable#370). The public one is imported by its name.
#[test]
fn a_public_name_beside_another_modules_own_is_imported_by_its_name() {
    let root = std::env::temp_dir().join(format!("bloom-native-file-imports-own-{}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Own\",\n  platforms: [.android(26)],\n  targets: [.module(\"Payments\"), .module(\"RiskKit\"), .module(\"Risk\", dependencies: [\"Payments\", \"RiskKit\"])]\n)\n",
        ),
        (
            "Sources/Payments/PaymentDetail.bloom",
            "func decisionTone(_ decision: String) -> Int {\n  decision.count\n}\n\npublic func paymentTone(_ decision: String) -> Int {\n  decisionTone(decision)\n}\n",
        ),
        (
            "Sources/RiskKit/Reviews.bloom",
            "public func decisionTone(_ decision: String) -> Int {\n  decision.isEmpty ? 0 : 1\n}\n",
        ),
        (
            "Sources/Risk/RiskParts.bloom",
            "import Payments\nimport RiskKit\n\npublic func tones(_ decision: String) -> Int {\n  decisionTone(decision) + paymentTone(decision)\n}\n",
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
    let risk = file("RiskParts");
    assert!(risk.contains("import bloom.own.riskkit.decisionTone\n"), "{risk}");
    assert!(!risk.contains("import bloom.own.payments.decisionTone"), "{risk}");
    // Payments' own file calls its own, as Kotlin's same package does without an import.
    let payments = file("PaymentDetail");
    assert!(!payments.contains("import bloom.own.riskkit.decisionTone"), "{payments}");
}

/// A public type of an app module named as a runtime class (Inbox's `ComposerAttachment` beside `so.oxy.bloom.ui.ComposerAttachment`,
/// renamed in Inbox#401 to get past kotlinc): to Bloom the name is the app's, but another module's file star-imports both packages and
/// kotlinc called the name unresolved. The app's is imported by its name there, and the runtime's class the emitter writes for a
/// composer's files is written by its full name. `scripts/compile-goldens.sh` compiles the package with kotlinc.
#[test]
fn an_app_type_named_as_a_runtime_class_is_imported_by_its_name() {
    let root =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden-packages/runtime_name_clash");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let file = |stem: &str| {
        files
            .iter()
            .find(|f| f.path.file_stem().is_some_and(|s| s == stem))
            .map(|f| f.text.clone())
            .unwrap_or_else(|| panic!("no {stem}.kt"))
    };
    let composer = file("Composer");
    assert!(composer.contains("\nimport bloom.clash.compose.ComposerAttachment\n"), "{composer}");
    assert!(composer.contains("so.oxy.bloom.ui.ComposerAttachment(id = it.id"), "{composer}");
    // The declaring module's own files prefer their package's, as Kotlin does with no import; the runtime's is by its full name.
    let bar = file("ComposeBar");
    assert!(!bar.contains("import bloom.clash.compose.ComposerAttachment"), "{bar}");
    assert!(bar.contains("so.oxy.bloom.ui.ComposerAttachment(id = it.id"), "{bar}");
}
