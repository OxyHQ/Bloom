//! `text.foldedForSearch()`: the standard library's fold (`localizedStandardContains`' own: accents off, lower case), public, so a
//! host that searches its own text (Gemies' find bar) matches as Bloom's search does. Kotlin calls the runtime's `foldedForSearch`
//! (`Externs.kt`) through the standard library's member; Swift calls the runtime's `String.foldedForSearch()` (`Core.swift`).

fn package(platform: &str) -> std::path::PathBuf {
    let root =
        std::env::temp_dir().join(format!("bloom-native-fold-{}-{}", platform.len(), std::process::id()));
    let module = root.join("Sources/Find");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!("let package = Package(\n  name: \"Find\",\n  platforms: [{platform}],\n  targets: [.module(\"Find\")]\n)\n"),
    )
    .expect("manifest");
    std::fs::write(
        module.join("Find.bloom"),
        "public func matches(_ line: String, _ query: String) -> Bool {\n  line.foldedForSearch().contains(query.foldedForSearch())\n}\n",
    )
    .expect("source");
    root
}

#[test]
fn kotlin_and_swift_fold_as_the_search_does() {
    let root = package(".android(26)");
    let app = bloom_native::load_with_std(&root, &["Core"]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("foldedForSearch("), "{text}");

    let root = package(".iOS(17)");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains(".foldedForSearch()"), "{text}");
}
