//! App Links on Kotlin: `App(links:)` becomes verified App Links, and a link's path opens its
//! `Routable` route.

/// Deep links: the manifest's filters for the app's scheme and, verified, its `links:` hosts, and
/// each `Routable` enum's way back from a path to a route.
#[test]
fn a_deep_link_opens_the_route_its_path_names() {
    let root = std::env::temp_dir().join(format!("bloom-native-links-{}", std::process::id()));
    let module = root.join("Sources/Links");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Mention\",\n  platforms: [.android(26)],\n  app: App(id: \"org.mention.app\", schemes: [\"mention\"], links: [\"mention.org\", \"www.mention.org\"]),\n  targets: [.module(\"Links\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public enum Route: Routable {\n  case home\n  case post(id: String)\n  case page(n: Int)\n  case pick(of: [String])\n  case trendGraph\n  case search(query: String?)\n  case liveRoom(id: String, tab: String?)\n}\n\n\
         public enum Tabbed: Routable {\n  case feed\n  case videos\n}\n\n\
         public struct App: View {\n  var body: some View {\n    NavigationStack(root: Route.home) { route in\n      Text(\"Hi\")\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let dir = root.join("project");
    bloom_native::android::write_project(&dir, &program, "org.mention.app.dev").expect("project");
    let manifest = std::fs::read_to_string(dir.join("app/src/main/AndroidManifest.xml")).unwrap_or_default();
    let activity =
        std::fs::read_to_string(dir.join("app/src/main/kotlin/org/mention/app/dev/MainActivity.kt"))
            .unwrap_or_default();
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kt: String = files.iter().map(|f| f.text.clone()).collect();
    for want in [
        "override val routeTable: RouteTable? get() = Companion",
        "run {\n        if (segments.size == 1 && segments[0] == \"home\") {\n          return Home\n",
        "if (segments.size == 2 && segments[0] == \"post\") {\n          val v0 = segments[1]\n          if (v0 != null) return Post(v0)\n",
        "val v0 = segments[1].toLongOrNull()\n          if (v0 != null) return Page(v0)",
        "entries.firstOrNull { it.routeSegments == segments }",
        // The one list both route tables hold to (bloomc's navigation tests, routing.ts's): a
        // case's segment is its kebab name, and an Optional last value may be left off.
        "data object TrendGraph : Route { override val routeSegments: List<String> get() = listOf(\"trend-graph\") }",
        "if (segments.size == 1 && segments[0] == \"trend-graph\") {\n          return TrendGraph\n",
        "get() = listOf(\"search\") + listOfNotNull(query?.let { \"${it}\" })",
        "if ((segments.size == 1 || segments.size == 2) && segments[0] == \"search\") {\n          val v0 = if (segments.size < 2) null else segments[1]\n          return Search(v0)\n",
        "get() = listOf(\"live-room\", \"${id}\") + listOfNotNull(tab?.let { \"${it}\" })",
        "if ((segments.size == 2 || segments.size == 3) && segments[0] == \"live-room\") {\n          val v0 = segments[1]\n          val v1 = if (segments.size < 3) null else segments[2]\n          if (v0 != null) return LiveRoom(v0, v1)\n",
    ] {
        assert!(kt.contains(want), "{want}\n{kt}");
    }
    // A list is no path segment: no link opens `.pick`.
    assert!(!kt.contains("segments[0] == \"pick\""), "{kt}");
    assert!(
        manifest.contains("<intent-filter android:autoVerify=\"true\">")
            && manifest.contains("<data android:scheme=\"https\" />")
            && manifest.contains("<data android:host=\"mention.org\" />")
            && manifest.contains("<data android:host=\"www.mention.org\" />")
            && manifest.contains("<data android:scheme=\"mention\" />")
            && manifest.contains("android:name=\"android.intent.category.BROWSABLE\""),
        "{manifest}"
    );
    assert!(
        activity.contains("intent?.data?.let { Navigation.open(it) }")
            && activity.contains("override fun onNewIntent(intent: android.content.Intent)"),
        "{activity}"
    );
}
