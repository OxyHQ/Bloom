//! A package imports the modules of another by `path:` (`.package("Kit", path: "../Kit")`): the
//! checker reads them, the Kotlin backend compiles them into the app's program, and the standalone
//! Android build copies the Kotlin of the library's `.native` targets with the app's own.
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

fn write(path: &Path, text: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, text).unwrap();
}

fn bloom(cwd: &Path, args: &[&str]) -> std::process::Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).current_dir(cwd).args(args).output().unwrap()
}

fn stderr(output: &std::process::Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned() + &String::from_utf8_lossy(&output.stdout)
}

/// `Kit`, a library of one module that calls a `.native` target, and `Travel`, an app that depends
/// on it by path. `dependencies` is what `TravelKit` lists.
fn fixture(name: &str, dependencies: &str) -> (PathBuf, PathBuf) {
    let root = std::env::temp_dir().join(format!("bloom-path-deps-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let kit = root.join("Kit");
    write(
        &kit.join("Package.bloom"),
        "let package = Package(
  name: \"Kit\",
  platforms: [.android(26), .web],
  dependencies: [
    .package(\"Bloom\", from: \"3.0.0\"),
  ],
  targets: [
    .module(\"KitCore\", dependencies: [\"Probe\"]),
    .native(\"Probe\", kotlin: \"Native/Probe/kt\"),
  ]
)
",
    );
    write(
        &kit.join("Native/Probe/Probe.bloom"),
        "extern native \"Probe\" {\n  @extern(\"readSlot\") public func readSlot(_ name: String) async throws -> [String: String]\n}\n",
    );
    write(
        &kit.join("Native/Probe/kt/so/oxy/bloom/std/Probe.kt"),
        "package so.oxy.bloom.std\n\nsuspend fun readSlot(name: String): Map<String, String> = mapOf(\"slot\" to name)\n",
    );
    write(
        &kit.join("Sources/KitCore/Reading.bloom"),
        "import Probe

public struct Reading {
  public let value: String
  public init(value: String) { self.value = value }
}

public func reading() async -> Reading {
  let found = try? await readSlot(\"a\")
  return Reading(value: found?[\"slot\"] ?? \"none\")
}

func hidden() -> Int { 1 }
",
    );
    let travel = root.join("Travel");
    let made = bloom(&root, &["new", "Travel", "--template", "package-app"]);
    assert!(made.status.success(), "{}", stderr(&made));
    let manifest = fs::read_to_string(travel.join("Package.bloom")).unwrap();
    write(
        &travel.join("Package.bloom"),
        &manifest
            .replace(
                ".package(\"Bloom\", from: \"3.0.0\"),",
                ".package(\"Bloom\", from: \"3.0.0\"),\n    .package(\"Kit\", path: \"../Kit\"),",
            )
            .replace(".module(\"TravelKit\"),", &format!(".module(\"TravelKit\"{dependencies}),")),
    );
    write(
        &travel.join("Sources/TravelKit/Slotted.bloom"),
        "import KitCore\n\npublic func slotted() async -> String {\n  let found = await reading()\n  return found.value\n}\n",
    );
    (root, travel)
}

const DEPENDS: &str = ", dependencies: [\"Kit\"]";

#[test]
fn a_module_of_a_package_on_disk_is_imported_and_checked_by_its_declarations() {
    let (root, travel) = fixture("check", DEPENDS);
    let checked = bloom(&travel, &["check"]);
    assert!(checked.status.success(), "{}", stderr(&checked));
    // Its types cross: a field it does not declare is the checker's error, not a missing module.
    let file = travel.join("Sources/TravelKit/Slotted.bloom");
    let source = fs::read_to_string(&file).unwrap();
    fs::write(&file, source.replace("found.value", "found.nope")).unwrap();
    let wrong = stderr(&bloom(&travel, &["check"]));
    assert!(wrong.contains("B0205") && wrong.contains("has no field `nope`"), "{wrong}");
    // What it does not export stays its own.
    fs::write(&file, source.replace("found.value", "String(hidden())")).unwrap();
    let hidden = stderr(&bloom(&travel, &["check"]));
    assert!(hidden.contains("hidden"), "{hidden}");
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn a_package_on_disk_is_imported_only_by_a_target_that_depends_on_it() {
    let (root, travel) = fixture("undeclared", "");
    let wrong = stderr(&bloom(&travel, &["check"]));
    assert!(
        wrong.contains("B0802") && wrong.contains("`TravelKit` does not depend on package `Kit`"),
        "{wrong}"
    );
    assert!(wrong.contains("add \"Kit\" to `.module(\"TravelKit\", dependencies: […])`"), "{wrong}");
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn two_packages_with_a_module_of_one_name_are_ambiguous() {
    let (root, travel) = fixture("ambiguous", DEPENDS);
    let other = root.join("Other");
    write(
        &other.join("Package.bloom"),
        "let package = Package(name: \"Other\", targets: [.module(\"KitCore\")])\n",
    );
    write(&other.join("Sources/KitCore/Other.bloom"), "public func other() -> Int { 2 }\n");
    let manifest = fs::read_to_string(travel.join("Package.bloom")).unwrap();
    write(
        &travel.join("Package.bloom"),
        &manifest
            .replace(
                ".package(\"Kit\", path: \"../Kit\"),",
                ".package(\"Kit\", path: \"../Kit\"),\n    .package(\"Other\", path: \"../Other\"),",
            )
            .replace("dependencies: [\"Kit\"]", "dependencies: [\"Kit\", \"Other\"]"),
    );
    let wrong = stderr(&bloom(&travel, &["check"]));
    assert!(
        wrong.contains("B0807") && wrong.contains("module `KitCore` is in more than one package"),
        "{wrong}"
    );
    let _ = fs::remove_dir_all(&root);
}

/// The library's module is compiled into the app's program under the app's Kotlin package, the
/// importing file sees it, and the Kotlin of the library's `.native` target is copied with the app's.
#[test]
fn the_android_project_compiles_the_modules_and_native_kotlin_of_a_package_on_disk() {
    let (root, travel) = fixture("android", DEPENDS);
    let built = bloom(&travel, &["build", "android", "--generate"]);
    assert!(built.status.success(), "{}", stderr(&built));
    let kotlin = travel.join(".bloom/native/android/app/src/main/kotlin");
    let reading = fs::read_to_string(kotlin.join("bloom/travel/kitcore/Reading.kt")).unwrap();
    assert!(reading.contains("package bloom.travel.kitcore"), "{reading}");
    assert!(reading.contains("bloomTry { readSlot(\"a\") }"), "{reading}");
    let slotted = fs::read_to_string(kotlin.join("bloom/travel/travelkit/Slotted.kt")).unwrap();
    assert!(
        slotted.contains("import bloom.travel.kitcore.*") && slotted.contains("val found = reading()"),
        "{slotted}"
    );
    let probe = fs::read_to_string(kotlin.join("so/oxy/bloom/std/Probe.kt")).unwrap();
    assert!(probe.contains("suspend fun readSlot"), "{probe}");
    // A library module the app does not import is not compiled in.
    write(&root.join("Kit/Sources/KitCore/Unused.bloom"), "public func unused() -> Int { 3 }\n");
    let again = bloom(&travel, &["build", "android", "--generate"]);
    assert!(again.status.success(), "{}", stderr(&again));
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn a_library_native_target_without_its_kotlin_is_an_error_naming_the_package() {
    let (root, travel) = fixture("ghost", DEPENDS);
    fs::remove_dir_all(root.join("Kit/Native/Probe/kt")).unwrap();
    let built = bloom(&travel, &["build", "android", "--generate"]);
    assert!(!built.status.success());
    assert!(
        stderr(&built).contains("the native target `Probe` of the package `Kit` has no Kotlin"),
        "{}",
        stderr(&built)
    );
    let _ = fs::remove_dir_all(&root);
}

/// A library of pure Bloom (no `.native` target) and an app over it: the TypeScript lane, which builds
/// the web and runs the tests, takes the library's modules where they are. Each file is built at its path
/// from the nearest directory that holds the app and the library, so the relative imports the compiler
/// wrote between them still name the right files, and nothing is written into the library.
fn pure_fixture(name: &str) -> (PathBuf, PathBuf) {
    let root = std::env::temp_dir().join(format!("bloom-path-deps-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let kit = root.join("Kit");
    write(
        &kit.join("Package.bloom"),
        "let package = Package(\n  name: \"Kit\",\n  platforms: [.android(26), .web],\n  targets: [.module(\"KitCore\")]\n)\n",
    );
    write(
        &kit.join("Sources/KitCore/Words.bloom"),
        "public func shout(_ text: String) -> String { text.uppercased() + \"!\" }\n",
    );
    let made = bloom(&root, &["new", "Travel", "--template", "package-app"]);
    assert!(made.status.success(), "{}", stderr(&made));
    let travel = root.join("Travel");
    let manifest = fs::read_to_string(travel.join("Package.bloom")).unwrap();
    write(
        &travel.join("Package.bloom"),
        &manifest
            .replace(
                ".package(\"Bloom\", from: \"3.0.0\"),",
                ".package(\"Bloom\", from: \"3.0.0\"),\n    .package(\"Kit\", path: \"../Kit\"),",
            )
            .replace(".module(\"TravelKit\"),", ".module(\"TravelKit\", dependencies: [\"Kit\"]),"),
    );
    write(
        &travel.join("Sources/TravelKit/Shouting.bloom"),
        "import KitCore\n\npublic func loud(name: String) -> String { shout(name) }\n",
    );
    write(
        &travel.join("Sources/Travel/App.bloom"),
        "import TravelKit\n\npublic struct App: View {\n  public var body: some View {\n    Text(loud(name: \"from the library\"))\n  }\n}\n",
    );
    write(
        &travel.join("Tests/TravelKitTests/ShoutingTests.bloom"),
        "import TravelKit\n\ntest(\"shouts through the library\") {\n  #expect(loud(name: \"ada\") == \"ADA!\")\n}\n",
    );
    (root, travel)
}

#[test]
fn the_dom_build_takes_the_modules_of_a_package_on_disk_and_writes_nothing_into_it() {
    let (root, travel) = pure_fixture("dom");
    let before: Vec<_> =
        fs::read_dir(root.join("Kit/Sources/KitCore")).unwrap().flatten().map(|e| e.file_name()).collect();
    let built = bloom(&travel, &["build", "web", "--renderer", "dom"]);
    assert!(built.status.success(), "{}", stderr(&built));
    let js = fs::read_to_string(travel.join(".bloom/dist/web/entry.js")).unwrap();
    assert!(
        js.contains("from the library") && js.contains("toUpperCase"),
        "the library's module was not bundled"
    );
    let after: Vec<_> =
        fs::read_dir(root.join("Kit/Sources/KitCore")).unwrap().flatten().map(|e| e.file_name()).collect();
    assert_eq!(before, after, "the build wrote into the library");
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn bloom_test_loads_a_module_that_imports_a_package_on_disk() {
    let (root, travel) = pure_fixture("test");
    let ran = bloom(&travel, &["test"]);
    assert!(ran.status.success(), "{}", stderr(&ran));
    assert!(stderr(&ran).contains("2 pass") && stderr(&ran).contains("0 fail"), "{}", stderr(&ran));
    assert!(!root.join("Kit/Sources/KitCore/Words.bloom.ts").exists(), "the test run wrote into the library");
    let _ = fs::remove_dir_all(&root);
}

/// A package on disk named like a target: the label of a path dependency is the app's to choose, and the
/// error says to choose another (`import` names modules, never the package).
#[test]
fn a_package_on_disk_named_like_a_target_says_how_to_name_it() {
    let (root, travel) = fixture("named", DEPENDS);
    let manifest = fs::read_to_string(travel.join("Package.bloom")).unwrap();
    write(
        &travel.join("Package.bloom"),
        &manifest
            .replace(".package(\"Kit\", path: \"../Kit\")", ".package(\"Travel\", path: \"../Kit\")")
            .replace("dependencies: [\"Kit\"]", "dependencies: [\"Travel\"]"),
    );
    let wrong = stderr(&bloom(&travel, &["check"]));
    assert!(
        wrong.contains("B0813") && wrong.contains("`Travel` is both a target and a package dependency"),
        "{wrong}"
    );
    assert!(wrong.contains("call it something else (`.package(\"TravelKit\", path: …)`"), "{wrong}");
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn installed_sdk_resolves_the_same_ui_in_app_and_transitive_library() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("sdk-dependencies");
    let app = root.join("App");
    let sdk = root.join("sdk");
    let lib = root.join("Library");
    write(
        &sdk.join("ui/Package.bloom"),
        r#"let package = Package(name: "BloomUI", targets: [.module("Pictures")])"#,
    );
    write(&sdk.join("ui/Sources/Pictures/Kit.bloom"), "public let framed = 7\n");
    write(
        &lib.join("bloom.json"),
        r#"{"name":"Library","dependencies":{"BloomUI":{"path":"../missing/Bloom/ui"}}}"#,
    );
    write(&lib.join("Sources/Camera/Camera.bloom"), "import Pictures\npublic let picture = framed\n");
    write(
        &app.join("Package.bloom"),
        r#"let package = Package(name: "App", dependencies: [
          .package("BloomUI", path: "../missing/Bloom/ui"), .package("Library", path: "../Library")
        ], targets: [.module("Welcome", dependencies: ["BloomUI", "Library"])])"#,
    );
    write(
        &app.join("Sources/Welcome/Hello.bloom"),
        "import Pictures\nimport Camera\npublic let greeting = framed + picture\n",
    );
    let output = Command::new(env!("CARGO_BIN_EXE_bloom"))
        .current_dir(&app)
        .env("BLOOM_SDK_ROOT", &sdk)
        .args(["check", "--platform", "web,android"])
        .output()
        .unwrap();
    assert!(output.status.success(), "{}", stderr(&output));
    assert!(!bloom(&app, &["check"]).status.success(), "a checkout still uses its own paths");
}
