//! `present(route)` and `complete(value)` on the Kotlin backend: the awaited value is the runtime's generic `present`, typed by the
//! call's own declaration (`val files: List<String>? = present(Route.picker)`), and the runtime answers it with what the screen
//! completes with, or null once the screen goes any other way.

fn emit(source: &str) -> (String, Vec<String>) {
    // One directory per test: they run in threads of the same process.
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root = std::env::temp_dir().join(format!("bloom-native-present-{}-{name}", std::process::id()));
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
    (files.iter().map(|f| f.text.clone()).collect(), problems.into_iter().map(|p| p.message).collect())
}

fn runtime(file: &str) -> String {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/ui")
        .join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

#[test]
fn a_presented_route_returns_what_its_screen_completes_with() {
    let (text, problems) = emit(
        "public enum Route: Routable {\n  case home\n  case picker\n}\n\npublic func pick() async -> Int {\n  let files: [String]? = await present(Route.picker)\n  return files?.count ?? 0\n}\n\npublic func choose() {\n  complete([\"a.png\"])\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("val files: List<String>? = present(Route.picker)"), "{text}");
    assert!(text.contains("complete(listOf(\"a.png\"))"), "{text}");
}

#[test]
fn the_runtime_answers_a_presentation_once() {
    let navigation = runtime("Navigation.kt");
    assert!(navigation.contains("suspend fun <R, T> present(route: R): T?"), "{navigation}");
    assert!(navigation.contains("fun <T> complete(value: T)"));
    // Any way a presented screen goes but `complete` (Back, a drag, the scrim, a replace) answers null.
    let leave = navigation.find("internal fun leave(entry: RouteEntry").expect("leave");
    assert!(navigation[leave..].contains("entry.presented?.complete(null)"));
    assert!(navigation.contains("top.presented?.complete(null)"), "a replace answers none");
}
