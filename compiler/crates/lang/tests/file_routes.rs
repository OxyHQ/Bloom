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
        (
            "tabs-content",
            vec![("u/_tabs.bloom", screen("Tabs", ""))],
            "B0853",
            "takes no `let content: View`",
        ),
        (
            "tabs-value",
            vec![("u/[name]/_tabs.bloom", screen("Tabs", "  let id: String\n  let content: View\n"))],
            "B0853",
            "takes `id`, which its folder's address does not hold",
        ),
        (
            "tabs-and-layout",
            vec![
                ("u/_tabs.bloom", screen("Tabs", "  let content: View\n")),
                ("u/_layout.bloom", screen("Frame", "  let content: View\n")),
            ],
            "B0853",
            "a `_layout.bloom` and a `_tabs.bloom`",
        ),
        (
            "tabs-in-tabs",
            vec![
                ("u/_tabs.bloom", screen("Tabs", "  let content: View\n")),
                ("u/v/_tabs.bloom", screen("Inner", "  let content: View\n")),
            ],
            "B0853",
            "inside the folder of another",
        ),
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
        (
            "optional-then-value",
            vec![("c/[[a]]/[b].bloom", screen("CScreen", "  let a: String?\n  let b: String\n"))],
            "B0850",
            "has only such values after it",
        ),
        (
            "optional-same-address",
            vec![
                ("clips/index.bloom", screen("ClipsScreen", "")),
                (
                    "clips/[[postId]]/[[mediaIndex]].bloom",
                    screen("ClipScreen", "  let postId: String?\n  let mediaIndex: Int?\n"),
                ),
            ],
            "B0851",
            "both the address `/clips`",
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

/// `_tabs.bloom`: its folder's screens are its tabs. Each case carries its folder's address as `@tab`; the cases share one arm, which draws the
/// tabs view (its values read from whichever tab the route is) around `TabContent`; the tab in front is drawn by a view of its own, inside the
/// layouts under the tabs folder, and the layouts above it are around the tabs view.
#[test]
fn a_tabs_folder_is_one_screen_and_its_tabs() {
    let screen = |name: &str, props: &str| {
        format!("struct {name}: View {{\n{props}  var body: some View {{ Text(\"x\") }}\n}}\n")
    };
    let files = [
        HOME,
        ("_layout.bloom", &*screen("RootLayout", "  let content: View\n")),
        (
            "@[username]/(tabs)/_tabs.bloom",
            &*screen("ProfileTabs", "  let username: String\n  let content: View\n"),
        ),
        ("@[username]/(tabs)/index.bloom", &*screen("ProfilePosts", "  let username: String\n")),
        ("@[username]/(tabs)/media.bloom", &*screen("ProfileMedia", "  let username: String\n")),
        ("@[username]/(tabs)/lane/_layout.bloom", &*screen("LaneFrame", "  let content: View\n")),
        (
            "@[username]/(tabs)/lane/[laneId].bloom",
            &*screen("Lane", "  let username: String\n  let laneId: String\n"),
        ),
        ("@[username]/followers.bloom", &*screen("Followers", "  let username: String\n")),
    ];
    let (root, problems) = routes("tabs", &files);
    assert!(problems.is_empty(), "{problems:?}");
    let text = fs::read_to_string(root.join("Sources/App/Routes.generated.bloom")).unwrap();
    for part in [
        "  @route(\"/@:username\")\n  @tab(\"/@:username\")\n  case profilePosts(username: String)\n",
        "  @route(\"/@:username/media\")\n  @tab(\"/@:username\")\n  case profileMedia(username: String)\n",
        "  @route(\"/@:username/lane/:laneId\")\n  @tab(\"/@:username\")\n  case lane(username: String, laneId: String)\n",
        // One arm for the tabs: the root layout around the tabs view around the tab in front.
        "    case .profilePosts, .profileMedia, .lane:\n      RootLayout { ProfileTabs(username: tabsOfProfileTabsUsername(route)!) { TabContent(of: route) { tab in TabsOfProfileTabs(route: tab) } } }\n",
        // A screen beside the tabs folder is no tab.
        "    case let .followers(username):\n      RootLayout { Followers(username: username) }\n",
        // The tab in front, inside the layouts under the tabs folder.
        "private struct TabsOfProfileTabs: View {",
        "    case let .lane(username, laneId):\n      LaneFrame { Lane(username: username, laneId: laneId) }\n",
        "    case let .profileMedia(username):\n      ProfileMedia(username: username)\n",
        "    default:\n      EmptyView()\n",
        // The tabs view's value, from whichever tab.
        "private func tabsOfProfileTabsUsername(_ route: Route) -> String? {",
        "  case let .lane(username, _): return username\n",
    ] {
        assert!(text.contains(part), "no {part:?} in\n{text}");
    }
    assert!(!text.contains("@tab(\"/@:username\")\n  case followers"), "{text}");
    // What each case draws, for a web build that loads a route's screen with it: the layouts, the tabs view, the screen.
    let table = bloom_lang::file_routes::route_views(&root.join("Sources/App/app"), false);
    assert_eq!(table.root, "home");
    let of = |case: &str| table.views.get(case).map(|v| v.join(" > ")).unwrap_or_default();
    assert_eq!(of("home"), "RootLayout > HomeScreen");
    assert_eq!(of("followers"), "RootLayout > Followers");
    assert_eq!(of("profileMedia"), "RootLayout > ProfileTabs > ProfileMedia");
    assert_eq!(of("lane"), "RootLayout > ProfileTabs > LaneFrame > Lane");
    let _ = fs::remove_dir_all(root);
}

/// Two `_tabs.bloom` in sibling groups of one folder (`@[username]/(tabs)/` and `@[username]/(connections)/`) are two screens at one address: each
/// keeps its group in its `@tab`, so the stack going from `/@ada` to `/@ada/followers` draws the connections' tabs view, never the profile's with no
/// tab for followers (an empty screen on Mention's web). A lone tabs folder keeps its bare address.
#[test]
fn tabs_folders_in_sibling_groups_are_two_screens() {
    let screen = |name: &str, props: &str| {
        format!("struct {name}: View {{\n{props}  var body: some View {{ Text(\"x\") }}\n}}\n")
    };
    let files = [
        HOME,
        (
            "@[username]/(tabs)/_tabs.bloom",
            &*screen("ProfileTabs", "  let username: String\n  let content: View\n"),
        ),
        ("@[username]/(tabs)/index.bloom", &*screen("ProfilePosts", "  let username: String\n")),
        ("@[username]/(tabs)/media.bloom", &*screen("ProfileMedia", "  let username: String\n")),
        (
            "@[username]/(connections)/_tabs.bloom",
            &*screen("ConnectionsTabs", "  let username: String\n  let content: View\n"),
        ),
        ("@[username]/(connections)/followers.bloom", &*screen("Followers", "  let username: String\n")),
        ("@[username]/(connections)/following.bloom", &*screen("Following", "  let username: String\n")),
        ("explore/(tabs)/_tabs.bloom", &*screen("ExploreTabs", "  let content: View\n")),
        ("explore/(tabs)/index.bloom", &*screen("ExploreAll", "")),
    ];
    let (root, problems) = routes("sibling-tabs", &files);
    assert!(problems.is_empty(), "{problems:?}");
    let text = fs::read_to_string(root.join("Sources/App/Routes.generated.bloom")).unwrap();
    for part in [
        "  @route(\"/@:username\")\n  @tab(\"/@:username/(tabs)\")\n  case profilePosts(username: String)\n",
        "  @route(\"/@:username/media\")\n  @tab(\"/@:username/(tabs)\")\n  case profileMedia(username: String)\n",
        "  @route(\"/@:username/followers\")\n  @tab(\"/@:username/(connections)\")\n  case followers(username: String)\n",
        "  @route(\"/@:username/following\")\n  @tab(\"/@:username/(connections)\")\n  case following(username: String)\n",
        "  @route(\"/explore\")\n  @tab(\"/explore\")\n  case exploreAll\n",
        "    case .profilePosts, .profileMedia:\n      ProfileTabs(",
        "    case .followers, .following:\n      ConnectionsTabs(",
    ] {
        assert!(text.contains(part), "no {part:?} in\n{text}");
    }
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

/// `[[postId]]/[[mediaIndex]].bloom`: a folder whose value the address may leave off, with only such values under it, is one route at each of its
/// addresses (`/clips`, `/clips/42`, `/clips/42/1`); `@reuse` on a screen is its case's.
#[test]
fn an_optional_folder_is_one_route_and_a_screen_can_reuse_itself() {
    let (root, problems) = routes(
        "optional-folder",
        &[
            HOME,
            (
                "clips/[[postId]]/[[mediaIndex]].bloom",
                "struct ClipScreen: View {\n  let postId: String?\n  let mediaIndex: Int?\n  var body: some View { Text(\"x\") }\n}\n",
            ),
            (
                "watch/[id].bloom",
                "@reuse\nstruct WatchScreen: View {\n  let id: String\n  var body: some View { Text(id) }\n}\n",
            ),
        ],
    );
    assert!(problems.is_empty(), "{problems:?}");
    let text = fs::read_to_string(root.join("Sources/App/Routes.generated.bloom")).unwrap();
    assert!(
        text.contains(
            "@route(\"/clips/:postId/:mediaIndex\")\n  case clip(postId: String?, mediaIndex: Int?)"
        ),
        "{text}"
    );
    assert!(text.contains("@route(\"/watch/:id\")\n  @reuse\n  case watch(id: String)"), "{text}");
    assert!(!text.contains("@reuse\n  case clip"), "{text}");
    let _ = fs::remove_dir_all(root);
}

/// `@query("screen")`: a screen's value whose name in the address's query is not its own (a keyword of the language, `screen`, or no identifier,
/// `redirect-uri`) is read and written under that name: its case's `@route` names it after a `?`. A mistake in one is named.
#[test]
fn a_query_value_is_read_under_the_name_the_screen_gives_it() {
    let (root, problems) = routes(
        "query-names",
        &[
            HOME,
            (
                "login.bloom",
                "struct LoginScreen: View {\n  let error: String?\n  @query(\"screen\") let startsAt: String?\n  @query(\"redirect-uri\") let redirect: String?\n  var body: some View { Text(\"x\") }\n}\n",
            ),
        ],
    );
    assert!(problems.is_empty(), "{problems:?}");
    let text = fs::read_to_string(root.join("Sources/App/Routes.generated.bloom")).unwrap();
    assert!(
        text.contains(
            "@route(\"/login?screen=:startsAt&redirect-uri=:redirect\")\n  case login(error: String?, startsAt: String?, redirect: String?)"
        ),
        "{text}"
    );
    let _ = fs::remove_dir_all(root);
    let said = |name: &str, screen: &str| {
        let (root, problems) = routes(name, &[HOME, ("p/[id].bloom", screen)]);
        let _ = fs::remove_dir_all(root);
        problems.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n")
    };
    assert!(
        said(
            "query-path",
            "struct PScreen: View {\n  @query(\"post\") let id: String\n  var body: some View { Text(id) }\n}\n"
        )
        .contains("the address's path value, never its query's `post`")
    );
    assert!(
        said(
            "query-twice",
            "struct PScreen: View {\n  let id: String\n  let tab: String?\n  @query(\"tab\") let other: String?\n  var body: some View { Text(id) }\n}\n"
        )
        .contains("read the query's `tab`")
    );
    assert!(
        said(
            "query-default",
            "struct PScreen: View {\n  let id: String\n  @query(\"tab\") var tab: String = \"a\"\n  var body: some View { Text(id) }\n}\n"
        )
        .contains("no value of `PScreen`'s address")
    );
    assert!(
        said(
            "query-name",
            "struct PScreen: View {\n  let id: String\n  @query(\"a b\") let tab: String?\n  var body: some View { Text(id) }\n}\n"
        )
        .contains("a query value's name is its text in the address")
    );
}
