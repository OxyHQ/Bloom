//! File routes (ADR 0010): a target's `routes:` folder is its `Route` enum and its `RouteScreen` view. The fixture's tree holds a static route,
//! a dynamic one, a prefix and a value, a catch-all, a group with its layout, a redirect, a platform file and `+not-found`; its committed
//! `Routes.generated.bloom` is what the toolchain writes from it (`BLOOM_BLESS=1` writes it again).

use std::fs;
use std::path::{Path, PathBuf};

use bloom_lang::file_routes::{GENERATED, Problem, generate, sync};

fn fixture() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/file-routes")
}

#[test]
fn the_tree_is_the_route_enum_and_its_screens() {
    let target = fixture().join("Sources/Shop");
    let text = generate(&target.join("app"), "Sources/Shop/app").unwrap_or_else(|p| panic!("{p:?}"));
    let golden = target.join(GENERATED);
    if std::env::var_os("BLOOM_BLESS").is_some() {
        fs::write(&golden, &text).unwrap();
    }
    assert_eq!(
        text,
        fs::read_to_string(&golden).unwrap(),
        "the generated routes changed: BLOOM_BLESS=1 writes them again"
    );
    // The root has no address of its own; every other case has its file's.
    assert!(text.contains("  case home\n"), "{text}");
    assert!(text.contains("@route(\"/p/:id\")\n  case p(id: String, ref: String?)"), "{text}");
    assert!(text.contains("@route(\"/p/:id/likes\")\n  case likes(id: String)"), "{text}");
    assert!(text.contains("@route(\"/@:handle\")\n  case profile(handle: String)"), "{text}");
    assert!(text.contains("@route(\"/docs/*rest\")\n  case docs(rest: [String])"), "{text}");
    // A group adds no segment, and its layout is drawn inside the root's.
    assert!(text.contains("@route(\"/cart\")"), "{text}");
    assert!(text.contains("case .cart:\n      RootLayout { ShopLayout { CartScreen() } }"), "{text}");
    // A screen that only redirects is a redirect.
    assert!(text.contains("@route(\"/deck\")\n  @redirect(\"/\")\n  case deck"), "{text}");
    // A platform file is the same route: one case.
    assert_eq!(text.matches("case search(").count(), 1, "{text}");
    // `+not-found` is last, at the rest of any address.
    assert!(text.trim_end().contains("@route(\"/*path\")\n  case notFound(path: [String])\n}"), "{text}");
    assert!(text.contains("case let .p(id, ref):\n      RootLayout { PScreen(id: id, ref: ref) }"), "{text}");
}

/// A package whose `app/` holds `files`, read by `sync`: what it writes, or its problems.
fn routes(name: &str, files: &[(&str, &str)]) -> (PathBuf, Vec<Problem>) {
    let root = std::env::temp_dir().join(format!("bloom-file-routes-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(root.join("Sources/App/app")).unwrap();
    let manifest = "let package = Package(name: \"App\", targets: [.app(\"App\", routes: \"app\")])";
    fs::write(root.join("Package.bloom"), manifest).unwrap();
    for (path, text) in files {
        let path = root.join("Sources/App/app").join(path);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }
    let manifest = bloom_lang::package::parse(manifest, "Package.bloom").unwrap();
    let problems = sync(&root, &manifest);
    (root, problems)
}

const HOME: (&str, &str) =
    ("index.bloom", "struct HomeScreen: View {\n  var body: some View { Text(\"Home\") }\n}\n");

fn codes(problems: &[Problem]) -> Vec<&str> {
    problems.iter().map(|p| p.code).collect()
}

#[test]
fn a_good_tree_writes_the_file_and_a_bad_one_says_why() {
    let (root, problems) = routes("good", &[HOME]);
    assert!(problems.is_empty(), "{problems:?}");
    assert!(
        fs::read_to_string(root.join("Sources/App/Routes.generated.bloom")).unwrap().contains("case home")
    );
    let _ = fs::remove_dir_all(root);

    let screen = |name: &str, props: &str| {
        format!("struct {name}: View {{\n{props}  var body: some View {{ Text(\"x\") }}\n}}\n")
    };
    // Each case: its folder, its route files, the code it reports and a word of the message.
    type Case<'a> = (&'a str, Vec<(&'a str, String)>, &'a str, &'a str);
    let cases: Vec<Case> = vec![
        (
            "no-root",
            vec![("settings.bloom", screen("SettingsScreen", ""))],
            "B0854",
            "add Sources/App/app/index.bloom",
        ),
        (
            "same-address",
            vec![
                ("p/[id].bloom", screen("PostScreen", "  let id: String\n")),
                ("p/[slug].bloom", screen("SlugScreen", "  let slug: String\n")),
            ],
            "B0851",
            "both the address `/p/:`",
        ),
        (
            "same-case",
            vec![("a.bloom", screen("Post", "")), ("b.bloom", screen("PostScreen", ""))],
            "B0851",
            "both name `Route.post`",
        ),
        (
            "missing-value",
            vec![("p/[id].bloom", screen("PostScreen", ""))],
            "B0852",
            "add `let id: String` to `PostScreen`",
        ),
        (
            "rest-type",
            vec![("docs/[...rest].bloom", screen("DocsScreen", "  let rest: String\n"))],
            "B0852",
            "write `let rest: [String]`",
        ),
        (
            "closure",
            vec![("a.bloom", screen("AScreen", "  let onTap: () -> Void\n"))],
            "B0852",
            "give this one a default",
        ),
        ("layout", vec![("_layout.bloom", screen("Frame", ""))], "B0853", "let content: View"),
        ("special", vec![("+html.bloom", screen("Html", ""))], "B0850", "`+html` is no route file"),
        (
            "two-views",
            vec![("a.bloom", format!("{}{}", screen("AScreen", ""), screen("Helper", "")))],
            "B0850",
            "make its helpers `private`",
        ),
        (
            "alternatives",
            vec![("a.bloom", screen("AScreen", "")), ("a.web.bloom", screen("WebScreen", ""))],
            "B0850",
            "declare one screen, with one name",
        ),
        (
            "rest-not-last",
            vec![("[...rest]/more.bloom", screen("MoreScreen", "  let rest: [String]\n"))],
            "B0850",
            "a catch-all is the address's last segment",
        ),
    ];
    for (name, files, code, says) in cases {
        let mut all: Vec<(&str, &str)> = files.iter().map(|(p, t)| (*p, t.as_str())).collect();
        if name != "no-root" {
            all.push(HOME);
        }
        let (root, problems) = routes(name, &all);
        assert_eq!(codes(&problems), [code], "{name}: {problems:?}");
        let shown = problems[0].to_string();
        assert!(shown.contains(says), "{name}: {shown}");
        assert!(
            !root.join("Sources/App/Routes.generated.bloom").exists(),
            "{name}: written despite its problems"
        );
        let _ = fs::remove_dir_all(root);
    }
    // A root that takes values: `/` holds none.
    let (root, problems) =
        routes("root-values", &[("index.bloom", &screen("HomeScreen", "  let id: String\n"))]);
    assert_eq!(codes(&problems), ["B0852"], "{problems:?}");
    let _ = fs::remove_dir_all(root);
}

#[test]
fn routes_is_a_folder_inside_the_target() {
    let ok = bloom_lang::package::parse(
        "let package = Package(name: \"A\", targets: [.app(\"A\", routes: \"app\"), .module(\"B\", routes: \"screens/app\")])",
        "Package.bloom",
    )
    .unwrap();
    assert_eq!(ok.targets[0].routes.as_deref(), Some("app"));
    assert_eq!(ok.targets[1].routes.as_deref(), Some("screens/app"));
    for bad in ["..", ".", "/app", "", "../app"] {
        let source = format!("let package = Package(name: \"A\", targets: [.app(\"A\", routes: \"{bad}\")])");
        let errors = bloom_lang::package::parse(&source, "Package.bloom").unwrap_err();
        assert!(
            errors.iter().any(|d| d.code == "B0811" && d.message.contains("not a folder inside the target")),
            "{bad}: {errors:?}"
        );
    }
    // A test target takes none.
    let errors = bloom_lang::package::parse(
        "let package = Package(name: \"A\", targets: [.tests(\"T\", routes: \"app\")])",
        "Package.bloom",
    )
    .unwrap_err();
    assert!(errors.iter().any(|d| d.code == "B0811"), "{errors:?}");
}
