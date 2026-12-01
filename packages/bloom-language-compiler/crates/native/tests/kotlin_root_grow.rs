//! A view whose body's root grows (`.grow()` there) on the Kotlin backend.

/// A view whose body's root grows (`VStack { … }.grow()`, React Native's root `flex: 1`) takes the
/// room left in a caller's row or column: Compose's weight is the caller's stack's, so the call
/// passes it in (native-screens-profile-3's media grid). A call that sizes the view in the stack
/// itself (`.shrink(.normal)`), or one outside a stack, passes none.
#[test]
fn a_view_whose_root_grows_takes_the_room_left_in_its_callers_stack() {
    let root = std::env::temp_dir().join(format!("bloom-native-grow-{}", std::process::id()));
    let module = root.join("Sources/Grid");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Grid\",\n  platforms: [.android(26)],\n  targets: [.module(\"Grid\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Grid.bloom"),
        "public struct Cell: View {\n  let n: Int\n  var body: some View {\n    VStack { Text(\"\\(n)\") }.grow().padding(.xs)\n  }\n}\npublic struct Fixed: View {\n  var body: some View {\n    Text(\"F\")\n  }\n}\npublic struct Grid: View {\n  var body: some View {\n    VStack {\n      HStack { Cell(n: 1); Cell(n: 2).shrink(.normal); Fixed() }\n      ZStack { Cell(n: 3) }\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("Cell(1L, modifier = Modifier.weight(1f))"), "{text}");
    assert!(text.contains("Cell(2L, modifier = Modifier.flexShrink(1f))"), "{text}");
    assert!(text.contains("Fixed()"), "{text}");
    assert!(text.contains("Cell(3L)\n"), "{text}");
}
