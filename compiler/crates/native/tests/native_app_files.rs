//! The files an app packs: `App(fonts:)` and `App(resources:)` become the Android project's assets, where the runtime reads
//! Bloom's faces by file name and `Image("name")` finds the images it packs.

#[test]
fn the_fonts_and_images_an_app_declares_are_in_the_projects_assets() {
    let root = std::env::temp_dir().join(format!("bloom-native-files-{}", std::process::id()));
    let module = root.join("Sources/Files");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::create_dir_all(root.join("Resources/Fonts")).expect("fonts");
    std::fs::create_dir_all(root.join("Resources/Images")).expect("images");
    std::fs::write(root.join("Resources/Fonts/Inter.ttf"), b"inter").expect("font");
    std::fs::write(root.join("Resources/Fonts/BlomusModernus-Regular.ttf"), b"regular").expect("font");
    std::fs::write(root.join("Resources/Images/pepe.png"), b"png").expect("image");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Files\",\n  platforms: [.android(26)],\n  app: App(id: \"so.bloom.files\", fonts: [\"Resources/Fonts/Inter.ttf\", \"Resources/Fonts/BlomusModernus-Regular.ttf\"], resources: [\"Resources/Images/pepe.png\"]),\n  targets: [.module(\"Files\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  var body: some View {\n    Image(\"pepe\")\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let dir = root.join("project");
    bloom_native::android::write_project(&dir, &program, "so.bloom.files").expect("project");
    let assets = dir.join("app/src/main/assets");
    let inter = std::fs::read(assets.join("fonts/Inter.ttf")).unwrap_or_default();
    let regular = std::fs::read(assets.join("fonts/BlomusModernus-Regular.ttf")).unwrap_or_default();
    let pepe = std::fs::read(assets.join("resources/pepe.png")).unwrap_or_default();
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(inter, b"inter");
    assert_eq!(regular, b"regular");
    assert_eq!(pepe, b"png");
}

#[test]
fn a_file_the_app_names_that_is_not_there_stops_the_build_by_its_name() {
    let root = std::env::temp_dir().join(format!("bloom-native-files-missing-{}", std::process::id()));
    let module = root.join("Sources/Files");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Files\",\n  platforms: [.android(26)],\n  app: App(id: \"so.bloom.files\", fonts: [\"Resources/Fonts/Missing.ttf\"]),\n  targets: [.module(\"Files\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  var body: some View {\n    Text(\"Hi\")\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let result = bloom_native::android::write_project(&root.join("project"), &program, "so.bloom.files");
    let _ = std::fs::remove_dir_all(&root);
    let error = result.expect_err("a missing font stops the build");
    assert!(error.contains("Resources/Fonts/Missing.ttf"), "{error}");
}
