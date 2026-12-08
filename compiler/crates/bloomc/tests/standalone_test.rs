//! A newly scaffolded package runs its tests without installing a JavaScript host.
use std::{
    fs,
    path::Path,
    process::{Command, Output},
};

fn bloom(dir: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).args(args).current_dir(dir).output().unwrap()
}

fn log(output: &Output) -> String {
    format!("{}{}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr))
}

#[test]
fn scaffold_runs_filtered_tests_and_reports_failures_without_installing_a_host() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-tests-{}", std::process::id()));
    fs::create_dir_all(&root).unwrap();
    let new = bloom(&root, &["new", "Notes", "--template", "package-app"]);
    assert!(new.status.success(), "{}", log(&new));
    let app = root.join("Notes");
    let original = bloom(&app, &["test"]);
    assert!(original.status.success() && log(&original).contains("1 pass"), "{}", log(&original));

    let tests = app.join("Tests/NotesKitTests/MoreTests.bloom");
    fs::write(&tests, "import NotesKit\n\ntest(\"a failing assertion\") {\n  #expect(greeting(name: \"Ada\") == \"Bye\")\n}\n").unwrap();
    let filtered = bloom(&app, &["test", "greet"]);
    assert!(filtered.status.success() && log(&filtered).contains("1 pass"), "{}", log(&filtered));

    let failing = bloom(&app, &["test"]);
    let report = log(&failing);
    assert!(
        !failing.status.success()
            && report.contains("Hello, Ada!")
            && report.contains("Bye")
            && report.contains("1 fail"),
        "{report}"
    );
    assert!(!app.join("node_modules").exists());
    assert!(!app.join(".bloom/build").exists());
    fs::remove_dir_all(&root).unwrap();
}

/// A module that draws an avatar (the DOM runtime's `agent-avatar` modules, and the generated tables they import) loads in `bloom test`
/// and builds with `--renderer dom`: the runtime the CLI embeds holds every module the runtime imports (`agent-avatar-account-colors.generated`
/// was missing, and every package that draws an `AgentAvatar` failed with `Cannot find module`).
#[test]
fn a_package_that_draws_an_agent_avatar_tests_and_builds_for_the_dom() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-avatars-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    for dir in ["Sources/Faces", "Sources/FacesCore", "Tests/FacesTests"] {
        fs::create_dir_all(root.join(dir)).unwrap();
    }
    fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Faces\",\n  platforms: [.web],\n  targets: [\n    .app(\"Faces\", dependencies: [\"FacesCore\"]),\n    .module(\"FacesCore\"),\n    .tests(\"FacesTests\", dependencies: [\"FacesCore\"]),\n  ]\n)\n",
    )
    .unwrap();
    fs::write(
        root.join("Sources/FacesCore/Gemie.bloom"),
        "public struct Gemie {\n  public var id: String\n  public var name: String\n  public var preset: String\n  public var accountColor: String? = none\n}\n\npublic func tint(_ gemie: Gemie) -> String { gemie.accountColor ?? \"none\" }\n\npublic struct Mark: View {\n  public let who: Gemie\n  public var body: some View {\n    AgentAvatar({ preset: who.preset, accountColor: who.accountColor })\n  }\n}\n",
    )
    .unwrap();
    fs::write(
        root.join("Sources/Faces/App.bloom"),
        "import FacesCore\n\npublic struct App: View {\n  public var body: some View {\n    VStack {\n      AgentAvatar({ preset: \"blue_beret\", accountColor: \"violet\" })\n      AvatarGroup([Gemie(id: \"a\", name: \"Pepe\", preset: \"blue_beret\", accountColor: \"sky\")]).layout(.conversation).size(.lg)\n    }\n  }\n}\n",
    )
    .unwrap();
    fs::write(
        root.join("Tests/FacesTests/FacesTests.bloom"),
        "import FacesCore\n\ntest(\"the account colour is the gemie's paint\") {\n  #expect(tint(Gemie(id: \"a\", name: \"Pepe\", preset: \"blue_beret\", accountColor: \"sky\")) == \"sky\")\n}\n",
    )
    .unwrap();
    let tested = bloom(&root, &["test"]);
    assert!(tested.status.success() && log(&tested).contains("1 pass"), "{}", log(&tested));
    let built = bloom(&root, &["build", "web", "--renderer", "dom"]);
    assert!(built.status.success(), "{}", log(&built));
    fs::remove_dir_all(&root).unwrap();
}

/// A module file that exists only as platform alternatives (`Where.web.bloom`, `Where.native.bloom`) is imported by its
/// base name (`./Where`): `bloom test` finds the web's (it looked for `Where.ts` and failed with `Cannot find module`).
#[test]
fn a_file_that_is_only_platform_alternatives_runs_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-alternatives-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    for dir in ["Sources/Kit", "Tests/KitTests"] {
        fs::create_dir_all(root.join(dir)).unwrap();
    }
    fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Kit\",\n  platforms: [.android(26), .web],\n  targets: [\n    .module(\"Kit\"),\n    .tests(\"KitTests\", dependencies: [\"Kit\"]),\n  ]\n)\n",
    )
    .unwrap();
    fs::write(root.join("Sources/Kit/Where.web.bloom"), "public func place() -> String { \"web\" }\n")
        .unwrap();
    fs::write(root.join("Sources/Kit/Where.native.bloom"), "public func place() -> String { \"native\" }\n")
        .unwrap();
    fs::write(root.join("Sources/Kit/Hello.bloom"), "public func hello() -> String { \"hi \\(place())\" }\n")
        .unwrap();
    fs::write(
        root.join("Tests/KitTests/KitTests.bloom"),
        "import Kit\n\ntest(\"the web's alternative\") {\n  #expect(hello() == \"hi web\")\n}\n",
    )
    .unwrap();
    let tested = bloom(&root, &["test"]);
    assert!(tested.status.success() && log(&tested).contains("1 pass"), "{}", log(&tested));
    fs::remove_dir_all(&root).unwrap();
}

/// The standard library's secure random, raw `localStorage`, `withTimeout`, `AppLifecycle`, `Browser` and `QRCode` run in
/// `bloom test` (Bun: `crypto.getRandomValues`, memory for the raw store, no document and no window).
#[test]
fn the_sign_in_primitives_of_the_standard_library_run_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-primitives-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/primitives-package");
    for file in ["Package.bloom", "Sources/Kit/Kit.bloom", "Tests/KitTests/KitTests.bloom"] {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::copy(fixture.join(file), &to).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains(" 0 fail"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}
