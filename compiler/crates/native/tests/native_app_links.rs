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
        "kotlin.run {\n        if (segments.size == 1 && segments[0] == \"home\") {\n          return Home\n",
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
        activity.contains("(so.oxy.bloom.ui.BloomShareTarget.route(this, intent, null) ?: intent?.data)?.let { Navigation.open(it) }")
            && !manifest.contains("android.intent.action.SEND")
            && activity.contains("override fun onNewIntent(intent: android.content.Intent)"),
        "{activity}"
    );
    // A cold start's link waits for the stack with its query, which the route's values (and its
    // redirect, `mention://videos?postId=42`) come from; the Robolectric test below runs it.
    let navigation = bloom_native::android::runtime_sources(&program)
        .into_iter()
        .find(|file| file.path.ends_with("Navigation.kt"))
        .expect("Navigation.kt")
        .text;
    for want in [
        "pending = segments to query",
        "Navigation.pending?.let { (segments, query) ->",
        "created.open(segments, query)",
        "return nav.open(segments, query)",
    ] {
        assert!(navigation.contains(want), "{want}");
    }
}

/// `App(shareTarget:)`: the manifest offers the app for a share of its types (and several files of its file types), and the activity
/// hands a share to the route it names, at a cold start and while the app runs.
#[test]
fn a_share_opens_the_route_the_share_target_names() {
    let root = std::env::temp_dir().join(format!("bloom-native-share-{}", std::process::id()));
    let module = root.join("Sources/Share");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Mention\",\n  platforms: [.android(26)],\n  app: App(id: \"org.mention.app\", shareTarget: ShareTarget(path: \"/compose\", types: [\"text/*\", \"image/*\", \"video/*\"])),\n  targets: [.module(\"Share\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public enum Route: Routable {\n  case home\n  case compose(text: String?, files: String?)\n}\n\n\
         public struct App: View {\n  var body: some View {\n    NavigationStack(root: Route.home) { route in\n      Text(\"Hi\")\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let dir = root.join("project");
    bloom_native::android::write_project(&dir, &program, "org.mention.app").expect("project");
    let manifest = std::fs::read_to_string(dir.join("app/src/main/AndroidManifest.xml")).unwrap_or_default();
    let activity = std::fs::read_to_string(dir.join("app/src/main/kotlin/org/mention/app/MainActivity.kt"))
        .unwrap_or_default();
    let runtime = bloom_native::android::runtime_sources(&program)
        .into_iter()
        .find(|file| file.path.ends_with("ShareTarget.kt"))
        .expect("ShareTarget.kt")
        .text;
    let _ = std::fs::remove_dir_all(&root);
    let send = "<action android:name=\"android.intent.action.SEND\" />\n        <category android:name=\"android.intent.category.DEFAULT\" />\n        <data android:mimeType=\"text/*\" />\n        <data android:mimeType=\"image/*\" />\n        <data android:mimeType=\"video/*\" />\n";
    let multiple = "<action android:name=\"android.intent.action.SEND_MULTIPLE\" />\n        <category android:name=\"android.intent.category.DEFAULT\" />\n        <data android:mimeType=\"image/*\" />\n        <data android:mimeType=\"video/*\" />\n      </intent-filter>";
    assert!(manifest.contains(send) && manifest.contains(multiple), "{manifest}");
    assert_eq!(
        activity
            .matches("(so.oxy.bloom.ui.BloomShareTarget.route(this, intent, \"/compose\") ?: intent")
            .count(),
        2,
        "{activity}"
    );
    for want in [
        "appendQueryParameter(\"text\", it)",
        "appendQueryParameter(\"title\", it)",
        "appendQueryParameter(\"files\"",
        "appendQueryParameter(\"fileTypes\"",
    ] {
        assert!(runtime.contains(want), "{want}");
    }
}

/// A link's query reaches its route (`mention://videos?postId=42`, the redirect of the old
/// Clips address, needs its `postId`), at a cold start as well as while the app runs.
/// Run with Gradle 9.4.1 on PATH and the Android 37 SDK installed:
/// cargo test -p bloom_native --test native_app_links -- --ignored
#[test]
#[ignore = "builds a generated Android app and runs Compose on Robolectric (no emulator required)"]
fn a_deep_link_keeps_its_query_at_a_cold_start_and_while_the_app_runs() {
    use std::{fs, process::Command};
    let root = std::env::temp_dir().join(format!("bloom-compose-link-query-{}", std::process::id()));
    let source = root.join("links");
    fs::create_dir_all(source.join("Sources/Links")).unwrap();
    fs::write(
        source.join("Package.bloom"),
        "let package = Package(\n  name: \"Links\",\n  platforms: [.android(26)],\n  app: App(id: \"org.mention.linkcheck\", schemes: [\"mention\"], links: [\"mention.org\"]),\n  targets: [.app(\"Links\")]\n)\n",
    )
    .unwrap();
    fs::write(
        source.join("Sources/Links/App.bloom"),
        "public enum Route: Routable {\n  case home\n  @route(\"/videos\")\n  case videos(postId: String?, mediaIndex: String?)\n}\n\n\
         public struct App: View {\n  var body: some View {\n    NavigationStack(root: Route.home) { route in\n      switch route {\n      case .home:\n        Text(\"Home\")\n      case .videos(let postId, _):\n        Text(\"Videos \\(postId ?? \"none\")\")\n      }\n    }\n  }\n}\n",
    )
    .unwrap();
    let project = root.join("generated");
    let generate = Command::new(env!("CARGO_BIN_EXE_bloom-native"))
        .args(["emit", "--target", "kotlin-compose"])
        .arg(&source)
        .args(["--std", "JSON,Core", "--android-project"])
        .arg(&project)
        .args(["--app-id", "org.mention.linkcheck"])
        .status()
        .expect("generate the links app");
    assert!(generate.success());
    let app = project.join("app");
    let gradle_file = app.join("build.gradle.kts");
    let mut gradle = fs::read_to_string(&gradle_file).unwrap();
    gradle.push_str(
        r#"
android { testOptions.unitTests.isIncludeAndroidResources = true }
dependencies {
  testImplementation("junit:junit:4.13.2")
  testImplementation("org.robolectric:robolectric:4.15.1")
  testImplementation("androidx.compose.ui:ui-test-junit4:1.12.1")
}
"#,
    );
    fs::write(gradle_file, gradle).unwrap();
    let tests = app.join("src/test/kotlin");
    fs::create_dir_all(&tests).unwrap();
    fs::write(tests.join("DeepLinkQueryTest.kt"), include_str!("android/DeepLinkQueryTest.kt")).unwrap();
    let result = Command::new("gradle")
        .current_dir(&project)
        .args(["--console=plain", ":app:testDebugUnitTest"])
        .status()
        .expect("Gradle 9.4.1 on PATH");
    assert!(result.success(), "generated project retained at {}", project.display());
    fs::remove_dir_all(root).unwrap();
}
