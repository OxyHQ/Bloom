//! `import lazy` on the Kotlin backend: one APK holds every view, so a lazy view is a static call
//! (as Metro inlines `import()`), `Deferred` draws its content and `preload` does nothing.

/// A lazy import of a file of the same module stays an import (it is what makes the view lazy on
/// the web), with no "is a file of this module" warning, and draws as the plain call.
#[test]
fn a_lazy_view_is_a_static_call_and_preload_does_nothing() {
    let root = std::env::temp_dir().join(format!("bloom-native-lazy-import-{}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Lazy\",\n  platforms: [.android(26)],\n  targets: [.module(\"Screens\")]\n)\n",
        ),
        (
            "Sources/Screens/Panel.bloom",
            "public struct Panel: View {\n  let title: String\n  var body: some View { Text(title) }\n}\n",
        ),
        (
            "Sources/Screens/Host.bloom",
            "import lazy { Panel } from \"./Panel\"\n\npublic struct Host: View {\n  var body: some View {\n    VStack {\n      Deferred { Panel(title: \"Hi\") } placeholder: { Text(\"Loading\") }\n    }\n    .onAppear { preload(Panel) }\n  }\n}\n",
        ),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root);
    let _ = std::fs::remove_dir_all(&root);
    let program =
        program.unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let host = files.iter().find(|f| f.text.contains("fun Host(")).expect("Host's file");
    assert!(host.text.contains("Panel(\"Hi\")"), "{}", host.text);
    assert!(!host.text.contains("Loading"), "{}", host.text);
    assert!(!host.text.contains("Deferred"), "{}", host.text);
    assert!(!host.text.contains("preload"), "{}", host.text);
}

/// A lazy view of another module (`import lazy { Panel } from "Sheets"`) is the same static call: the module's file is compiled as any
/// import of it is.
#[test]
fn a_lazy_view_of_another_module_is_a_static_call() {
    let root = std::env::temp_dir().join(format!("bloom-native-lazy-module-{}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Lazy\",\n  platforms: [.android(26)],\n  targets: [.module(\"Screens\", dependencies: [\"Sheets\"]), .module(\"Sheets\")]\n)\n",
        ),
        (
            "Sources/Sheets/Panel.bloom",
            "public struct Panel: View {\n  let title: String\n  var body: some View { Text(title) }\n}\n",
        ),
        (
            "Sources/Screens/Host.bloom",
            "import lazy { Panel } from \"Sheets\"\n\npublic struct Host: View {\n  var body: some View {\n    Deferred { Panel(title: \"Hi\") } placeholder: { Text(\"Loading\") }\n  }\n}\n",
        ),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root);
    let _ = std::fs::remove_dir_all(&root);
    let program =
        program.unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let host = files.iter().find(|f| f.text.contains("fun Host(")).expect("Host's file");
    assert!(host.text.contains("Panel(\"Hi\", modifier = modifier)"), "{}", host.text);
    assert!(!host.text.contains("Loading"), "{}", host.text);
}

/// `Deferred`'s modifiers (`.frame`, `.padding`, as Oxy's sign-in panel sizes its card) go on a box around what it draws, as the DOM's
/// wrapper carries them: no view is reported, and the box holds the content.
#[test]
fn a_deferred_views_modifiers_go_on_a_box_around_it() {
    let root = std::env::temp_dir().join(format!("bloom-native-deferred-frame-{}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Lazy\",\n  platforms: [.android(26)],\n  targets: [.module(\"Screens\")]\n)\n",
        ),
        (
            "Sources/Screens/Panel.bloom",
            "public struct Panel: View {\n  let title: String\n  var body: some View { Text(title) }\n}\n",
        ),
        (
            "Sources/Screens/Host.bloom",
            "import lazy { Panel } from \"./Panel\"\n\npublic struct Host: View {\n  let wide: Bool\n  var body: some View {\n    Deferred { Panel(title: \"Hi\") } placeholder: { Text(\"Loading\") }\n      .frame(width: .full, maxWidth: wide ? 720.0 : 420.0)\n      .padding(.md)\n  }\n}\n",
        ),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root);
    let _ = std::fs::remove_dir_all(&root);
    let program =
        program.unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let host = files.iter().find(|f| f.text.contains("fun Host(")).expect("Host's file");
    assert!(host.text.contains("androidx.compose.foundation.layout.Box(modifier = "), "{}", host.text);
    assert!(host.text.contains("propagateMinConstraints = true"), "{}", host.text);
    assert!(host.text.contains(".bloomFrame("), "{}", host.text);
    assert!(host.text.contains(".bloomPadding("), "{}", host.text);
    assert!(host.text.contains("Panel(\"Hi\")"), "{}", host.text);
}
