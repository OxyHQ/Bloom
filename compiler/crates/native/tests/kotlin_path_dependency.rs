//! `bloom-native emit` of a package that depends on another by `path:` loads the modules of the library that
//! the program imports, not every module it has (a library of many modules, one of which does not build
//! against this toolchain, still serves a program that imports another). `bloom build android` already
//! loaded only the imported ones, through the app target.

use std::path::Path;

fn write(path: &Path, text: &str) {
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, text).unwrap();
}

#[test]
fn only_the_library_modules_the_program_imports_are_loaded() {
    let root = std::env::temp_dir().join(format!("bloom-native-path-dep-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    write(
        &root.join("Kit/Package.bloom"),
        "let package = Package(name: \"Kit\", platforms: [.android(26)], targets: [.module(\"Used\"), .module(\"Broken\")])\n",
    );
    write(&root.join("Kit/Sources/Used/Used.bloom"), "public func used() -> Int { 1 }\n");
    write(&root.join("Kit/Sources/Broken/Broken.bloom"), "public func broken() -> Int { missing() }\n");
    write(
        &root.join("App/Package.bloom"),
        "let package = Package(\n  name: \"App\",\n  platforms: [.android(26)],\n  dependencies: [.package(\"Kit\", path: \"../Kit\")],\n  targets: [.module(\"Screen\", dependencies: [\"Kit\"])]\n)\n",
    );
    write(
        &root.join("App/Sources/Screen/Screen.bloom"),
        "import Used\n\npublic func shown() -> Int { used() }\n",
    );
    let program = bloom_native::load_modules_for_target(
        &root.join("App"),
        &[],
        None,
        bloom_native::Target::KotlinCompose,
    )
    .unwrap_or_else(|p| panic!("{}", p[0].message));
    let names: Vec<&str> = program.modules.iter().filter(|m| !m.std).map(|m| m.name.as_str()).collect();
    assert_eq!(names, ["Screen", "Used"], "{names:?}");
    let _ = std::fs::remove_dir_all(&root);
}
