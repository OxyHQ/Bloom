//! A view's handle on the Kotlin backend (core's view handles, main's ruling "B"): a view's
//! `public func`s are an `interface <View>Handle` its caller's `BloomRef` holds.

/// Emits a package of `files` (paths under the package root): every emitted file as
/// `// <path>\n<text>`, and the problems reported.
fn emit(case: &str, files: &[(&str, &str)]) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-handles-{case}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root)
        .unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let (out, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let text = out.iter().map(|f| format!("// {}\n{}", f.path.display(), f.text)).collect();
    (text, problems.iter().map(|p| p.message.clone()).collect())
}

const MANIFEST: &str = "let package = Package(\n  name: \"Handles\",\n  platforms: [.android(26)],\n  targets: [.module(\"App\", dependencies: [\"Kit\"]), .module(\"Kit\")]\n)\n";

const FIELD: &str = "public struct Field: View {\n  let label: String\n  @State private var text = \"\"\n\n  public func clear() { text = \"\" }\n  public func save() async -> Bool { return !text.isEmpty }\n\n  var body: some View {\n    TextField($text, label)\n  }\n}\n";

/// A view of another module with a handle: its interface is public beside it, the caller holds a
/// `BloomRef` of it and passes it with `ref =`; an `async` function is `suspend` on both sides.
#[test]
fn a_view_of_another_module_is_held_by_its_handle() {
    let (kt, problems) = emit(
        "module",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Kit/Field.bloom", FIELD),
            (
                "Sources/App/Form.bloom",
                "import Kit\n\npublic struct Form: View {\n  @State private var field = ViewRef<Field>()\n  @State private var saved = false\n\n  var body: some View {\n    VStack {\n      Field(label: \"Name\").ref(field)\n      Button(Text(\"Save\")).onPress {\n        field?.clear()\n        Task { if let f = field { saved = await f.save() } }\n      }\n    }\n  }\n}\n",
            ),
        ],
    );
    assert!(problems.is_empty(), "{problems:?}\n{kt}");
    assert!(
        kt.contains("\ninterface FieldHandle {\n  fun clear()\n  suspend fun save(): Boolean\n}"),
        "{kt}"
    );
    assert!(
        kt.contains(
            "fun Field(label: String, ref: BloomRef<FieldHandle>? = null, modifier: Modifier = Modifier)"
        ),
        "{kt}"
    );
    assert!(kt.contains("override suspend fun save(): Boolean = saveLatest.value()"), "{kt}");
    assert!(kt.contains("val field = remember { BloomRef<FieldHandle>() }"), "{kt}");
    assert!(kt.contains("Field(\"Name\", ref = field)"), "{kt}");
    assert!(kt.contains("field.current?.clear()"), "{kt}");
    assert!(kt.contains("val f = field.current"), "{kt}");
    // The checker's record of the handle is the interface, no record class.
    assert!(!kt.contains("Record_clear"), "{kt}");
}

/// A ref forwarded to a node's instance (`ViewRef<TextInputInstance>`, a protocol as React Native's
/// `TextInput` instance) has no Kotlin handle yet:
/// reported, never an unresolved name.
#[test]
fn a_ref_forwarded_to_a_node_is_reported() {
    let (kt, problems) = emit(
        "node",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Kit/Kit.bloom", "public let kit = 1\n"),
            (
                "Sources/App/Input.bloom",
                "public protocol TextInputInstance {\n  func focus()\n}\n\npublic struct Input: View {\n  @Forwarded let ref: ViewRef<TextInputInstance>?\n  @State private var text = \"\"\n\n  var body: some View {\n    TextField($text, \"Name\").ref(ref)\n  }\n}\n",
            ),
        ],
    );
    assert!(
        problems.iter().any(|p| p.contains("a forwarded ref to a node's instance")),
        "{problems:?}\n{kt}"
    );
    assert!(!kt.contains("BloomRef<"), "{kt}");
}
