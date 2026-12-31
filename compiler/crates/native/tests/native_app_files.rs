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

/// An app that packs no fonts still draws in Bloom's: Inter and BlomusModernus's two cuts are in every project's assets (with Inter's
/// licence), where `BloomFonts` reads them; one the app packs under a name of theirs (above: `Inter.ttf`) replaces Bloom's.
#[test]
fn every_app_has_blooms_faces_in_its_assets() {
    let root = std::env::temp_dir().join(format!("bloom-native-faces-{}", std::process::id()));
    let module = root.join("Sources/Plain");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Plain\",\n  platforms: [.android(26)],\n  app: App(id: \"so.bloom.plain\"),\n  targets: [.module(\"Plain\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  var body: some View {\n    Text(\"Hi\")\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let dir = root.join("project");
    bloom_native::android::write_project(&dir, &program, "so.bloom.plain").expect("project");
    let fonts = dir.join("app/src/main/assets/fonts");
    let bloom = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/assets/fonts");
    for name in [
        "InterVariable.ttf",
        "Inter-OFL.txt",
        "BlomusModernus-Regular.ttf",
        "BlomusModernus-Bold.ttf",
        "Caveat-Variable.ttf",
        "Caveat-OFL.txt",
    ] {
        let packed = std::fs::read(fonts.join(name)).unwrap_or_default();
        assert!(packed == std::fs::read(bloom.join(name)).unwrap(), "fonts/{name} is not Bloom's file");
    }
    let _ = std::fs::remove_dir_all(&root);
}

/// The app's `Inter.ttf` is its text face: Bloom's `InterVariable.ttf`, which the runtime would read first, is left out.
#[test]
fn an_apps_own_inter_leaves_blooms_out() {
    let root = std::env::temp_dir().join(format!("bloom-native-own-inter-{}", std::process::id()));
    let module = root.join("Sources/Own");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::create_dir_all(root.join("Resources/Fonts")).expect("fonts");
    std::fs::write(root.join("Resources/Fonts/Inter.ttf"), b"inter").expect("font");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Own\",\n  platforms: [.android(26)],\n  app: App(id: \"so.bloom.own\", fonts: [\"Resources/Fonts/Inter.ttf\"]),\n  targets: [.module(\"Own\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  var body: some View {\n    Text(\"Hi\")\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let dir = root.join("project");
    bloom_native::android::write_project(&dir, &program, "so.bloom.own").expect("project");
    let fonts = dir.join("app/src/main/assets/fonts");
    let variable = fonts.join("InterVariable.ttf").exists();
    let own = std::fs::read(fonts.join("Inter.ttf")).unwrap_or_default();
    let display = fonts.join("BlomusModernus-Bold.ttf").exists();
    let _ = std::fs::remove_dir_all(&root);
    assert!(!variable, "Bloom's InterVariable.ttf is packed beside the app's Inter.ttf");
    assert_eq!(own, b"inter");
    assert!(display, "the display face the app packs none of is Bloom's");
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
