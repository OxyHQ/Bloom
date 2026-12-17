//! `ViewSnapshot.render` on iOS: a view that is nowhere on screen drawn as a picture by `ImageRenderer` (BloomUI's
//! `Nodes/MediaRender.swift`, its Swift tests in `runtime/ios/Tests/BloomUITests/ViewSnapshotTests.swift`). The view is handed as it
//! is written, and the app's entry keeps its root's theme for it (`bloomSnapshotHost()`).

use std::path::PathBuf;

const APP: &str = "public struct App: View {\n  @State private var name = \"\"\n  public var body: some View {\n    Button(\"Photo\").onPress {\n      Task {\n        let photo = await ViewSnapshot.render(VStack { Text(\"photo\") }, width: 640.0, height: 640.0)\n        name = photo?.name ?? \"\"\n      }\n    }\n  }\n}\n";

#[test]
fn the_view_is_handed_to_the_renderer_and_the_root_keeps_its_theme() {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-view-snapshot-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Probe");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Probe\",\n  platforms: [.iOS(17)],\n  app: App(id: \"so.oxy.probe\"),\n  targets: [.app(\"Probe\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), APP).expect("source");
    let program = bloom_native::load_modules_for_target(&root, &[], None, bloom_native::Target::SwiftUI)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let emitted = bloom_native::emit(&program, bloom_native::Target::SwiftUI).expect("SwiftUI");
    let views: String = emitted.iter().map(|f| f.text.clone()).collect();
    assert!(
        views.contains("await ViewSnapshot.render(VStack {"),
        "the view as it is written, for `render<Content: View>`:\n{views}"
    );
    let out = root.join("app");
    bloom_native::swift::project::write_app_project(&out, &program, &emitted, "so.oxy.probe", 17)
        .expect("app");
    let entry = std::fs::read_dir(out.join("App"))
        .expect("App/")
        .flatten()
        .map(|e| e.path())
        .find(|p| {
            p.extension().is_some_and(|x| x == "swift")
                && std::fs::read_to_string(p).is_ok_and(|t| t.contains("@main"))
        })
        .expect("the app's entry");
    let text = std::fs::read_to_string(&entry).expect("entry");
    assert!(text.contains(".bloomToastHost()\n        .bloomSnapshotHost()"), "{text}");
    let _ = std::fs::remove_dir_all(&root);
}
