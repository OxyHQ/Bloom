//! `.transition(.reveal)` on the item of an id'd `ForEach`, on the Kotlin backend: the `for` is the runtime's `BloomItems` (`ItemPresence.kt`),
//! each item kept by its `.id`, coming in and going out on `ItemMotion`'s timings as the list changes. A `for` whose item carries no
//! transition is the plain loop it was.

fn emit(source: &str) -> String {
    let root = std::env::temp_dir().join(format!(
        "bloom-native-item-transition-{}-{}",
        source.len(),
        std::process::id()
    ));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Files");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Files\",\n  platforms: [.android(26)],\n  targets: [.module(\"Files\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Files.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

const FILES: &str =
    "public struct StoredFile: Equatable {\n  public let id: String\n  public let name: String\n}\n\n";

#[test]
fn a_for_whose_items_reveal_is_bloom_items_keyed_by_their_id() {
    let kotlin = emit(&format!(
        "{FILES}public struct Files: View {{\n  let files: [StoredFile]\n  var body: some View {{\n    VStack {{\n      ForEach(files) {{ file in\n        Text(file.name).id(file.id).transition(.reveal)\n      }}\n    }}\n  }}\n}}\n"
    ));
    assert!(
        kotlin.contains(
            "BloomItems(files, key = { file -> file.id }, transition = BloomTransition.reveal) { file ->"
        ),
        "{kotlin}"
    );
    assert!(!kotlin.contains("for (file in files)"), "{kotlin}");
}

#[test]
fn a_for_whose_items_have_no_transition_stays_a_loop() {
    let kotlin = emit(&format!(
        "{FILES}public struct Files: View {{\n  let files: [StoredFile]\n  var body: some View {{\n    VStack {{\n      ForEach(files) {{ file in\n        Text(file.name).id(file.id)\n      }}\n    }}\n  }}\n}}\n"
    ));
    assert!(kotlin.contains("for (file in files)"), "{kotlin}");
    assert!(!kotlin.contains("BloomItems("), "{kotlin}");
}
