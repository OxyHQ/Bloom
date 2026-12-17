//! A view passed to a node whose runtime function takes none, on the Kotlin backend: `bloom check --platform android` reports it,
//! never writes a call kotlinc refuses in the app's build ("Argument type mismatch: actual type is 'Function0<Unit>', but 'String'
//! was expected", which `AccordionTrigger(HStack { … })` met before its runtime took a view).

fn emit(source: &str) -> Vec<String> {
    let root = std::env::temp_dir().join(format!("bloom-native-view-arg-{}-{}", std::process::id(), source.len()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Titles");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Titles\",\n  platforms: [.android(26)],\n  targets: [.module(\"Titles\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Titles.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (_, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    problems.iter().map(|p| p.message.clone()).collect()
}

#[test]
fn a_view_a_node_does_not_take_is_reported() {
    let problems = emit(
        "public struct Titles: View {\n  var body: some View {\n    Card { CardHeader { CardTitle(HStack { Icon(.sparkling); Text(\"Summary\") }) } }\n  }\n}\n",
    );
    assert_eq!(problems, ["kotlin-compose: a view as `CardTitle`'s argument (the runtime's `CardTitle` takes none) is not supported by this backend yet"]);
}

#[test]
fn a_view_a_node_takes_is_drawn() {
    let problems = emit("public struct Titles: View {\n  var body: some View {\n    Button(HStack { Icon(.sparkling); Text(\"Summary\") })\n  }\n}\n");
    assert!(problems.is_empty(), "{problems:?}");
}
