//! Per-module manifests: with `.modules(in: "Sources")` among a package's targets, every
//! `Sources/<Name>/Module.bloom` (`let module = Module(dependencies: […])`) declares module
//! `<Name>`, read into the same target list as `Package.bloom`'s own. A new module adds a file
//! and never edits `Package.bloom`.

use std::path::{Path, PathBuf};

use bloom_lang::package::{self, TargetKind};
use bloom_lang::{Options, compile};

fn package_at(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root =
        bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("package_module_manifests").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn read(root: &Path) -> Result<package::Manifest, Vec<bloom_lang::Diagnostic>> {
    let path = root.join(package::MANIFEST);
    let source = std::fs::read_to_string(&path).unwrap();
    package::parse_package(&source, &path.to_string_lossy(), root)
}

fn build(root: &Path, file: &str) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), &Options::default())
}

fn codes(output: &bloom_lang::Output) -> Vec<&'static str> {
    output.diagnostics.iter().map(|d| d.code).collect()
}

const DISCOVERING: &str = r#"let package = Package(
  name: "Demo",
  targets: [
    .app("Demo", path: "App", dependencies: .everyModule),
    .modules(in: "Sources"),
  ]
)
"#;

const POSTS: &str = "public struct Post {\n  public let title: String\n}\n";
const FEED: &str =
    "import Posts\n\npublic func first(_ posts: [Post]) -> String {\n  posts.first?.title ?? \"\"\n}\n";
const APP: &str =
    "import Feed\nimport Posts\n\npublic func shown() -> String {\n  first([Post(title: \"a\")])\n}\n";

fn discovering(name: &str, extra: &[(&str, &str)]) -> PathBuf {
    let mut files = vec![
        ("Package.bloom", DISCOVERING),
        ("Sources/Posts/Module.bloom", "let module = Module()\n"),
        ("Sources/Posts/Post.bloom", POSTS),
        ("Sources/Feed/Module.bloom", "let module = Module(dependencies: [\"Posts\"], native: .island)\n"),
        ("Sources/Feed/First.bloom", FEED),
        ("App/Shown.bloom", APP),
    ];
    for (path, text) in extra {
        files.retain(|(p, _)| p != path);
        files.push((path, text));
    }
    package_at(name, &files)
}

#[test]
fn module_manifests_are_read_into_the_target_list() {
    let root = discovering("discovery", &[]);
    let manifest = read(&root).unwrap_or_else(|e| panic!("{e:#?}"));
    let names: Vec<&str> = manifest.targets.iter().map(|t| t.name.as_str()).collect();
    // The manifest's own targets first, then the modules in their directories' order.
    assert_eq!(names, ["Demo", "Feed", "Posts"]);
    let feed = &manifest.targets[1];
    assert_eq!(feed.kind, TargetKind::Module);
    assert_eq!(feed.dir(), PathBuf::from("Sources/Feed"));
    assert!(feed.island, "`native: .island` is read from Module.bloom");
    assert_eq!(feed.dependencies.iter().map(|(d, _)| d.as_str()).collect::<Vec<_>>(), ["Posts"]);
    assert_eq!(feed.declared_in.as_deref(), Some(Path::new("Sources/Feed/Module.bloom")));
    assert_eq!(manifest.targets[0].declared_in, None);
    let files: Vec<&Path> = manifest.module_files.iter().map(|f| f.path.as_path()).collect();
    assert_eq!(files, [Path::new("Sources/Feed/Module.bloom"), Path::new("Sources/Posts/Module.bloom")]);
    // Dependencies before dependents, across the files.
    let levels: Vec<Vec<&str>> = package::levels(&manifest)
        .into_iter()
        .map(|level| level.into_iter().map(|i| manifest.targets[i].name.as_str()).collect())
        .collect();
    assert_eq!(levels, [vec!["Posts"], vec!["Feed"], vec!["Demo"]]);
}

#[test]
fn every_module_is_each_module_of_the_package() {
    let root = discovering("every-module", &[]);
    let manifest = read(&root).unwrap();
    let app = &manifest.targets[0];
    assert!(app.every_module.is_some());
    let deps: Vec<&str> = app.dependencies.iter().map(|(d, _)| d.as_str()).collect();
    assert_eq!(deps, ["Feed", "Posts"]);
    // The app imports both without listing them.
    let out = build(&root, "App/Shown.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
}

#[test]
fn every_module_is_an_apps_alone() {
    let source = r#"let package = Package(
  name: "Demo",
  targets: [
    .app("Demo"),
    .module("Feed", dependencies: .everyModule),
  ]
)
"#;
    let errors = package::parse(source, "Package.bloom").unwrap_err();
    assert_eq!(errors.len(), 1, "{errors:#?}");
    assert_eq!(errors[0].code, "B0811");
    assert_eq!(errors[0].message, "only an `.app` depends on `.everyModule`");
}

#[test]
fn a_module_files_are_its_sources_without_its_manifest() {
    let root = discovering("sources", &[]);
    let loaded = bloom_lang::modules::load(&root);
    let graph = loaded.as_ref().as_ref().unwrap();
    let feed = graph.target("Feed").unwrap();
    let files: Vec<String> =
        graph.files(feed).iter().map(|f| f.file_name().unwrap().to_string_lossy().into_owned()).collect();
    assert_eq!(files, ["First.bloom"]);
    let out = build(&root, "Sources/Feed/First.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
}

#[test]
fn a_module_declared_twice_is_an_error_in_its_module_manifest() {
    let manifest = r#"let package = Package(
  name: "Demo",
  targets: [
    .app("Demo", path: "App", dependencies: .everyModule),
    .module("Posts"),
    .modules(in: "Sources"),
  ]
)
"#;
    let root = discovering("twice", &[("Package.bloom", manifest)]);
    let errors = read(&root).unwrap_err();
    assert_eq!(errors.len(), 1, "{errors:#?}");
    assert_eq!(errors[0].code, "B0813");
    assert_eq!(errors[0].message, "module `Posts` is declared in more than one place");
    assert!(errors[0].rendered.contains("Sources/Posts/Module.bloom"), "{}", errors[0].rendered);
    assert!(errors[0].rendered.contains("let module = Module()"), "{}", errors[0].rendered);
}

#[test]
fn an_unknown_module_suggests_its_module_manifest() {
    let app = "import Missing\n\npublic func shown() -> String {\n  \"\"\n}\n";
    let root = discovering("unknown", &[("App/Shown.bloom", app)]);
    let out = build(&root, "App/Shown.bloom");
    assert_eq!(codes(&out), ["B0801"], "{:#?}", out.diagnostics);
    assert_eq!(
        out.diagnostics[0].help.as_deref(),
        Some(
            "create Sources/Missing/Module.bloom (`let module = Module(dependencies: [])`) with the module's files beside it"
        )
    );
}

#[test]
fn a_module_imports_what_its_module_manifest_lists() {
    let root = discovering("undeclared", &[("Sources/Feed/Module.bloom", "let module = Module()\n")]);
    let out = build(&root, "Sources/Feed/First.bloom");
    let found: Vec<(&str, Option<&str>)> =
        out.diagnostics.iter().map(|d| (d.code, d.help.as_deref())).collect();
    assert_eq!(
        found.first(),
        Some(&("B0802", Some("add \"Posts\" to `Module(dependencies: […])` in Sources/Feed/Module.bloom"))),
        "{:#?}",
        out.diagnostics
    );
}

#[test]
fn apps_and_tests_stay_unimportable() {
    let manifest = r#"let package = Package(
  name: "Demo",
  targets: [
    .app("Demo", path: "App", dependencies: .everyModule),
    .tests("DemoTests", dependencies: ["Feed"]),
    .modules(in: "Sources"),
  ]
)
"#;
    let feed = "import Demo\n\npublic func first() -> String {\n  \"\"\n}\n";
    let root =
        discovering("unimportable", &[("Package.bloom", manifest), ("Sources/Feed/First.bloom", feed)]);
    let manifest = read(&root).unwrap();
    // `.everyModule` is the package's modules: never its tests.
    let deps: Vec<&str> = manifest.targets[0].dependencies.iter().map(|(d, _)| d.as_str()).collect();
    assert_eq!(deps, ["Feed", "Posts"]);
    let out = build(&root, "Sources/Feed/First.bloom");
    assert_eq!(codes(&out), ["B0802"], "{:#?}", out.diagnostics);
    assert_eq!(out.diagnostics[0].message, "`Demo` is an `.app` target");
    // A Module.bloom that depends on the app is the manifest's error.
    let root = discovering(
        "depends-on-app",
        &[("Sources/Feed/Module.bloom", "let module = Module(dependencies: [\"Demo\"])\n")],
    );
    let errors = read(&root).unwrap_err();
    // (With the app's `.everyModule`, the edge also closes a cycle, as it does in one manifest.)
    assert_eq!(errors[0].code, "B0816", "{errors:#?}");
    assert_eq!(errors[0].message, "`Demo` is an `.app` target");
    assert!(errors[0].rendered.contains("Sources/Feed/Module.bloom"), "{}", errors[0].rendered);
}

#[test]
fn a_cycle_across_module_manifests_is_found() {
    let root = discovering(
        "cycle",
        &[("Sources/Posts/Module.bloom", "let module = Module(dependencies: [\"Feed\"])\n")],
    );
    let errors = read(&root).unwrap_err();
    assert_eq!(errors.len(), 1, "{errors:#?}");
    assert_eq!(errors[0].code, "B0805");
    assert_eq!(errors[0].message, "the modules depend on each other: Feed → Posts → Feed");
    assert!(errors[0].rendered.contains("Sources/Feed/Module.bloom"), "{}", errors[0].rendered);
}

#[test]
fn a_dependency_of_the_manifest_on_a_discovered_module_resolves() {
    let manifest = r#"let package = Package(
  name: "Demo",
  targets: [
    .app("Demo", path: "App", dependencies: ["Feed", "Posts"]),
    .modules(in: "Sources"),
  ]
)
"#;
    let root = discovering("listed", &[("Package.bloom", manifest)]);
    assert!(read(&root).is_ok());
    // Read alone, the manifest does not know the modules beside their files: no error either.
    assert!(package::parse(manifest, "Package.bloom").is_ok());
    // A name no file declares is still unknown.
    let typo = manifest.replace("\"Posts\"]", "\"Post\"]");
    let root = discovering("listed-typo", &[("Package.bloom", &typo)]);
    let errors = read(&root).unwrap_err();
    assert_eq!(errors.len(), 1, "{errors:#?}");
    assert_eq!(errors[0].message, "no target or package `Post`");
    assert_eq!(errors[0].help.as_deref(), Some("did you mean \"Posts\"?"));
}

#[test]
fn module_manifest_mistakes_are_reported_in_their_file() {
    let root =
        discovering("mistakes", &[("Sources/Feed/Module.bloom", "let module = Module(name: \"Feed\")\n")]);
    let errors = read(&root).unwrap_err();
    assert_eq!(errors.len(), 1, "{errors:#?}");
    assert_eq!(errors[0].code, "B0811");
    assert_eq!(errors[0].message, "`Module` has no argument `name:`");
    assert!(errors[0].rendered.contains("Sources/Feed/Module.bloom"), "{}", errors[0].rendered);
    let root = discovering("wrong-head", &[("Sources/Feed/Module.bloom", "let package = Module()\n")]);
    let errors = read(&root).unwrap_err();
    assert_eq!(errors[0].message, "a module manifest is `let module = Module(…)`");
    let source = DISCOVERING
        .replace(".modules(in: \"Sources\"),", ".modules(in: \"Sources\"),\n    .modules(in: \"More\"),");
    // Two directories are read each; one directory twice is a mistake.
    assert!(package::parse(&source, "Package.bloom").is_ok());
    let source = DISCOVERING
        .replace(".modules(in: \"Sources\"),", ".modules(in: \"Sources\"),\n    .modules(in: \"Sources\"),");
    let errors = package::parse(&source, "Package.bloom").unwrap_err();
    assert_eq!(errors[0].message, "`.modules(in: \"Sources\")` is given twice");
    let source = DISCOVERING.replace("\"Sources\"", "\"../Sources\"");
    let errors = package::parse(&source, "Package.bloom").unwrap_err();
    assert_eq!(errors[0].message, "\"../Sources\" is not a directory of the package");
}

#[test]
fn a_manifest_without_modules_in_reads_as_before() {
    let manifest = r#"let package = Package(
  name: "Demo",
  targets: [
    .app("Demo", path: "App", dependencies: ["Feed"]),
    .module("Feed"),
  ]
)
"#;
    // A `Module.bloom` is not read without `.modules(in:)`.
    let root = discovering("unchanged", &[("Package.bloom", manifest)]);
    let read = read(&root).unwrap();
    assert_eq!(read, package::parse(manifest, "Package.bloom").unwrap());
    assert_eq!(read.targets.iter().map(|t| t.name.as_str()).collect::<Vec<_>>(), ["Demo", "Feed"]);
    assert!(read.module_files.is_empty() && read.modules_in.is_empty());
    assert!(read.targets.iter().all(|t| t.every_module.is_none() && t.declared_in.is_none()));
    // Its errors are as they were.
    let broken = manifest.replace("[\"Feed\"]", "[\"Fed\"]");
    let root = discovering("unchanged-broken", &[("Package.bloom", &broken)]);
    let alone = package::parse(&broken, &root.join("Package.bloom").to_string_lossy()).unwrap_err();
    let errors = self::read(&root).unwrap_err();
    assert_eq!(
        errors.iter().map(|d| &d.rendered).collect::<Vec<_>>(),
        alone.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
}

#[test]
fn an_added_or_changed_module_manifest_is_read_again() {
    let root = discovering("reload", &[]);
    let modules = |root: &Path| -> Vec<String> {
        let loaded = bloom_lang::modules::load(root);
        let graph = loaded.as_ref().as_ref().unwrap();
        graph.manifest.targets.iter().map(|t| format!("{}{:?}", t.name, t.dependencies.len())).collect()
    };
    assert_eq!(modules(&root), ["Demo2", "Feed1", "Posts0"]);
    std::fs::create_dir_all(root.join("Sources/Search")).unwrap();
    std::fs::write(
        root.join("Sources/Search/Module.bloom"),
        "let module = Module(dependencies: [\"Posts\"])\n",
    )
    .unwrap();
    assert_eq!(modules(&root), ["Demo3", "Feed1", "Posts0", "Search1"]);
    std::fs::write(
        root.join("Sources/Search/Module.bloom"),
        "let module = Module(dependencies: [\"Posts\", \"Feed\"])\n",
    )
    .unwrap();
    assert_eq!(modules(&root), ["Demo3", "Feed1", "Posts0", "Search2"]);
    std::fs::remove_file(root.join("Sources/Search/Module.bloom")).unwrap();
    assert_eq!(modules(&root), ["Demo2", "Feed1", "Posts0"]);
}

#[test]
fn a_compile_depends_on_every_module_manifest() {
    // The Metro and Jest transformers key a cached `.bloom` transform by the files its compile
    // read: each `Module.bloom` is one.
    let root = discovering("dependencies", &[]);
    let out = build(&root, "Sources/Feed/First.bloom");
    let root = bloom_lang::modules::absolute(&root);
    for file in ["Package.bloom", "Sources/Feed/Module.bloom", "Sources/Posts/Module.bloom"] {
        assert!(out.dependencies.contains(&root.join(file)), "{file}: {:#?}", out.dependencies);
    }
}

/// A package whose test targets declare themselves too: `.modules(in: "Tests")` beside `.modules(in: "Sources")`.
const DISCOVERING_TESTS: &str = r#"let package = Package(
  name: "Demo",
  targets: [
    .app("Demo", path: "App", dependencies: .everyModule),
    .modules(in: "Sources"),
    .modules(in: "Tests"),
  ]
)
"#;

#[test]
fn a_test_target_declares_itself_beside_its_files() {
    let root = discovering(
        "tests-discovery",
        &[
            ("Package.bloom", DISCOVERING_TESTS),
            ("Tests/FeedTests/Module.bloom", "let module = Tests(dependencies: [\"Feed\", \"Posts\"])\n"),
            (
                "Tests/FeedTests/First.test.bloom",
                "import Feed\nimport Posts\n\ntest(\"the first title\") {\n  #expect(first([Post(title: \"a\")]) == \"a\")\n}\n",
            ),
        ],
    );
    let manifest = read(&root).unwrap_or_else(|e| panic!("{e:#?}"));
    let names: Vec<&str> = manifest.targets.iter().map(|t| t.name.as_str()).collect();
    // The manifest's own targets, then each directory's in `.modules(in:)`'s order.
    assert_eq!(names, ["Demo", "Feed", "Posts", "FeedTests"]);
    let tests = &manifest.targets[3];
    assert_eq!(tests.kind, TargetKind::Tests);
    assert_eq!(tests.dir(), PathBuf::from("Tests/FeedTests"));
    assert_eq!(tests.dependencies.iter().map(|(d, _)| d.as_str()).collect::<Vec<_>>(), ["Feed", "Posts"]);
    assert_eq!(tests.declared_in.as_deref(), Some(Path::new("Tests/FeedTests/Module.bloom")));
    // `.everyModule` is the modules only: the app never depends on a test target.
    let app: Vec<&str> = manifest.targets[0].dependencies.iter().map(|(d, _)| d.as_str()).collect();
    assert_eq!(app, ["Feed", "Posts"]);
    let out = build(&root, "Tests/FeedTests/First.test.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
}

#[test]
fn a_test_target_takes_tests_labels_only() {
    let root = discovering(
        "tests-labels",
        &[
            ("Package.bloom", DISCOVERING_TESTS),
            (
                "Tests/FeedTests/Module.bloom",
                "let module = Tests(dependencies: [\"Feed\"], native: .island)\n",
            ),
        ],
    );
    let errors = read(&root).unwrap_err();
    assert_eq!(errors.len(), 1, "{errors:#?}");
    assert_eq!(errors[0].code, "B0811");
    assert_eq!(errors[0].message, "`Tests` has no argument `native:`");
}

#[test]
fn a_directory_is_read_once_and_a_module_is_where_its_manifest_is() {
    let twice = r#"let package = Package(
  name: "Demo",
  targets: [
    .modules(in: "Sources"),
    .modules(in: "Sources"),
  ]
)
"#;
    let errors = package::parse(twice, "Package.bloom").unwrap_err();
    assert_eq!(errors.len(), 1, "{errors:#?}");
    assert_eq!(errors[0].message, "`.modules(in: \"Sources\")` is given twice");

    // A module read from another directory than `Sources` is that directory's.
    let lib = r#"let package = Package(
  name: "Demo",
  targets: [
    .modules(in: "Lib"),
  ]
)
"#;
    let root = package_at(
        "lib-directory",
        &[
            ("Package.bloom", lib),
            ("Lib/Posts/Module.bloom", "let module = Module()\n"),
            ("Lib/Posts/Post.bloom", POSTS),
        ],
    );
    let manifest = read(&root).unwrap_or_else(|e| panic!("{e:#?}"));
    assert_eq!(manifest.targets[0].dir(), PathBuf::from("Lib/Posts"));
}

#[test]
fn a_name_two_manifests_declare_names_the_other_file() {
    let root = discovering(
        "tests-twice",
        &[
            ("Package.bloom", DISCOVERING_TESTS),
            ("Tests/Feed/Module.bloom", "let module = Tests(dependencies: [\"Feed\"])\n"),
        ],
    );
    let errors = read(&root).unwrap_err();
    let twice = errors.iter().find(|e| e.code == "B0813").unwrap_or_else(|| panic!("{errors:#?}"));
    assert!(twice.rendered.contains("Sources/Feed/Module.bloom declares it too"), "{twice:#?}");
}

#[test]
fn a_directory_without_its_module_manifest_is_an_error() {
    // A test target's directory with its tests but no Module.bloom would never run them.
    let root = discovering(
        "tests-undeclared",
        &[
            ("Package.bloom", DISCOVERING_TESTS),
            ("Tests/FeedTests/First.test.bloom", "import Feed\n\ntest(\"x\") {\n  #expect(true)\n}\n"),
        ],
    );
    let errors = read(&root).unwrap_err();
    assert_eq!(errors.len(), 1, "{errors:#?}");
    assert_eq!(errors[0].code, "B0816");
    assert_eq!(errors[0].message, "\"Tests/FeedTests\" holds .bloom files but no Module.bloom");
    // A directory Package.bloom declares a target in is declared: a package may move its test targets one at a time.
    let listed = DISCOVERING_TESTS.replace(
        ".modules(in: \"Tests\"),",
        ".modules(in: \"Tests\"),\n    .tests(\"FeedTests\", dependencies: [\"Feed\"]),",
    );
    let root = discovering(
        "tests-listed",
        &[
            ("Package.bloom", listed.as_str()),
            ("Tests/FeedTests/First.test.bloom", "import Feed\n\ntest(\"x\") {\n  #expect(true)\n}\n"),
        ],
    );
    let manifest = read(&root).unwrap_or_else(|e| panic!("{e:#?}"));
    assert!(manifest.targets.iter().any(|t| t.name == "FeedTests" && t.kind == TargetKind::Tests));
    // A directory with no .bloom file (assets, a README) is no target and no mistake.
    let root = discovering(
        "tests-assets",
        &[("Package.bloom", DISCOVERING_TESTS), ("Tests/fixtures/data.json", "{}\n")],
    );
    assert!(read(&root).is_ok());
}
