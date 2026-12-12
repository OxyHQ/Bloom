//! Links on Android open where they go (`runtime/android/so/oxy/bloom/ui/Links.kt`): the app's own web addresses at their route, any
//! other web address in the in-app browser (a Custom Tab, warmed up as the app starts), other schemes in the system's apps. The generated
//! project gives the opener every link goes through (the activity's root provides it as Compose's `LocalUriHandler`), the Custom Tabs
//! library, and the `<queries>` Android 11+ needs to see a Custom Tabs browser.

use std::path::PathBuf;

fn project(tag: &str) -> (String, String, String) {
    let root: PathBuf = std::env::temp_dir().join(format!("bloom-native-links-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Shop");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Shop\",\n  platforms: [.android(26)],\n  app: App(id: \"so.bloom.shop\"),\n  targets: [.app(\"Shop\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  public var body: some View { Text(\"x\") }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join("out");
    bloom_native::android::write_app_project(&out, &program, "so.bloom.shop", 26).expect("project");
    let read = |path: &str| std::fs::read_to_string(out.join(path)).unwrap_or_else(|e| panic!("{path}: {e}"));
    let manifest = read("app/src/main/AndroidManifest.xml");
    let gradle = read("app/build.gradle.kts");
    let activity = std::fs::read_dir(out.join("app/src/main/kotlin"))
        .ok()
        .and_then(|_| {
            walk(&out.join("app/src/main/kotlin")).into_iter().find(|p| p.ends_with("MainActivity.kt"))
        })
        .map(|p| std::fs::read_to_string(p).expect("activity"))
        .expect("MainActivity.kt");
    let _ = std::fs::remove_dir_all(&root);
    (manifest, gradle, activity)
}

fn walk(dir: &std::path::Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.is_dir() {
            out.extend(walk(&path));
        } else {
            out.push(path);
        }
    }
    out
}

#[test]
fn every_link_goes_through_the_apps_opener_and_the_in_app_browser() {
    let (manifest, gradle, activity) = project("all");
    assert!(manifest.contains("android.support.customtabs.action.CustomTabsService"), "{manifest}");
    assert!(
        manifest.contains("<category android:name=\"android.intent.category.BROWSABLE\" />"),
        "{manifest}"
    );
    assert!(gradle.contains("implementation(\"androidx.browser:browser:"), "{gradle}");
    assert!(activity.contains("so.oxy.bloom.ui.BloomLinkHost {"), "{activity}");
    // The root's other hosts: the D-pad's scroll pivot (`Focus.kt`, `docs/tv.mdx` §2) around the app.
    assert!(activity.contains("so.oxy.bloom.ui.BloomFocusHost { ConnectionFrame("), "{activity}");
}

#[test]
fn the_opener_sends_each_kind_of_link_where_it_goes() {
    let links = std::fs::read_to_string(
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Links.kt"),
    )
    .expect("Links.kt");
    // Web addresses: the app's own (its manifest answers them) at their route, others in a Custom Tab, else the default browser.
    assert!(
        links.contains(
            "\"http\", \"https\" -> if (answers(uri)) LinkDestination.app else LinkDestination.browser"
        ),
        "{links}"
    );
    assert!(
        links.contains("CustomTabsIntent.Builder(session)") && links.contains("SHARE_STATE_ON"),
        "{links}"
    );
    assert!(links.contains("catch (_: ActivityNotFoundException) {\n      view(context, uri)"), "{links}");
    // Other schemes go to the system; a path is a route; the browser is warmed up.
    assert!(links.contains("else -> LinkDestination.system"), "{links}");
    assert!(links.contains("return LinkDestination.route"), "{links}");
    assert!(links.contains("client.warmup(0L)"), "{links}");
}
