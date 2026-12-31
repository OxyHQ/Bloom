//! `BottomBar(…).onSearch(…).accessory { … }` on the Kotlin and Swift backends: search beside the tabs (its action and its name) and the view
//! above them (a mini player), handed to the Compose runtime's `BottomBar` as its `onSearch`, `searchLabel` and `accessory`, and to SwiftUI's
//! as its methods.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-bottom-bar-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Bar");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bar\",\n  platforms: [.iOS(17), .android(26)],\n  targets: [.module(\"Bar\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Bar.bloom"), source).expect("source");
    root
}

fn source(body: &str) -> String {
    format!(
        "public struct Probe: View {{\n  @State private var tab = \"home\"\n  @State private var searches = 0\n  var body: some View {{\n    {body}\n  }}\n}}\n"
    )
}

const BAR: &str = "BottomBar(Tab(route: \"home\", title: \"Home\", icon: \"home\"), Tab(route: \"library\", title: \"Library\", icon: \"music\")).selection($tab).onSearch({ searches += 1 }, \"Search music\").accessory { Text(\"Now playing\") }";

fn emit(tag: &str, body: &str) -> String {
    let root = package(tag, &source(body));
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

#[test]
fn search_and_the_accessory_reach_the_runtimes_bottom_bar() {
    let text = emit("search", BAR);
    assert!(text.contains("BottomBar(listOf("), "{text}");
    assert!(text.contains(", onSearch = {"), "{text}");
    assert!(text.contains(", searchLabel = \"Search music\""), "{text}");
    assert!(text.contains(", accessory = {"), "{text}");
}

#[test]
fn the_runtimes_bar_draws_search_on_the_one_button_and_the_accessory_on_the_glass() {
    let ui = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui");
    let navigation = std::fs::read_to_string(ui.join("Navigation.kt")).unwrap();
    assert!(navigation.contains("  onSearch: (() -> Unit)? = null,"), "BottomBar takes no search");
    // `BottomBar` is the app's one toolbar where the app places it: search and the accessory are drawn by `FloatingBottomBar`.
    assert!(navigation.contains(
        "      onSearch = onSearch,\n      searchLabel = searchLabel,\n      accessory = accessory,"
    ));
    assert!(navigation.contains("mode = host.mode(embedded = panel != null)"));
    assert!(navigation.contains("folded = panel?.folded == true"));
    let chrome = std::fs::read_to_string(ui.join("Chrome.kt")).unwrap();
    let bar = chrome.split("fun FloatingBottomBar(").nth(1).expect("FloatingBottomBar");
    assert!(
        bar.contains("          style = ButtonStyle.glass,\n          tint = Tone.neutral,\n          label = searchLabel,"),
        "search is not the glass Button"
    );
    assert!(
        bar.contains("                .bloomGlass(GlassValue.regular)\n"),
        "the accessory is not on the toolbar's glass"
    );
}

#[test]
fn swiftui_takes_search_and_the_accessory_as_the_bars_methods() {
    let root = package("swift", &source(BAR));
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.as_str()).collect();
    assert!(text.contains(".onSearch("), "{text}");
    assert!(text.contains("\"Search music\")"), "{text}");
    assert!(text.contains(".accessory {"), "{text}");
}
