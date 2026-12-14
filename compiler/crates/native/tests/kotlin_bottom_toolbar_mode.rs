//! `.bottomToolbar(mode)` on Kotlin (the toolbar contract §10): a screen declares what it wants of the app's one bottom toolbar (a
//! `BottomToolbarMode`: `.tabs`, `.docked`, `.search(…)`, `.reply(…)`, `.hidden`), its chrome tells its route, and the stack's one
//! `FloatingBottomBar` morphs to it, never mounted again. `.replacesBottomBar()` is gone: a screen's own bar (`.bottomToolbar(view)`) takes
//! the tabs' place, and `{ tabs: true }` keeps them under it. The runtime answers for the standard library's types (Navigation.bloom is the
//! runtime's stack, as `Tab` is), so these gates hold the two together, and the runtime's shape (one toolbar at the stack's root, the
//! live inset, the full-screen presentations that hide it).

use std::path::{Path, PathBuf};

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-bottom-mode-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Mode");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Mode\",\n  platforms: [.android(26)],\n  targets: [.module(\"Mode\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Mode.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, source: &str) -> String {
    let root = package(tag, source);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

fn read(relative: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join(relative);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

fn runtime(file: &str) -> String {
    read(&format!("../../../runtime/android/so/oxy/bloom/ui/{file}"))
}

const SCREENS: &str = r#"public struct Post: View {
  @State var draft: String = ""
  var body: some View {
    Text("Post")
      .title("Post")
      .bottomToolbar(BottomToolbarMode.reply("Reply to @nate", text: draft, onText: { words in draft = words })
        .avatar(DestinationAvatar(url: none, name: "Nate"))
        .action("image", "Gallery") { draft = "" }
        .onExpand { words in draft = words }
        .onSubmit { words in draft = "" }
        .sending(false))
  }
}
public struct Find: View {
  @State var query: String = ""
  var body: some View {
    Text("Find").bottomToolbar(BottomToolbarMode.search("Search", text: query, onText: { words in query = words }))
  }
}
public struct Clips: View {
  let reel: Bool
  var body: some View {
    Text("Clips").bottomToolbar(reel ? BottomToolbarMode.docked : BottomToolbarMode.tabs)
  }
}
public struct Camera: View {
  var body: some View {
    Text("Camera").bottomToolbar(BottomToolbarMode.hidden)
  }
}
"#;

#[test]
fn a_screens_mode_reaches_its_chrome() {
    let text = emit("modes", SCREENS);
    // The mode is the screen's own argument, built with the standard library's statics and builders as the runtime spells them.
    assert!(
        text.contains("bottomToolbarMode = BottomToolbarMode__reply(\"Reply to @nate\", text = draft, onText = { words ->"),
        "{text}"
    );
    assert!(
        text.contains(
            ").avatar(DestinationAvatar(url = null, name = \"Nate\")).action(\"image\", \"Gallery\", {"
        ),
        "{text}"
    );
    assert!(text.contains(").sending(false)"), "{text}");
    assert!(text.contains(").onExpand({ words ->"), "{text}");
    assert!(text.contains(").onSubmit({ words ->"), "{text}");
    assert!(
        text.contains("bottomToolbarMode = BottomToolbarMode__search(\"Search\", text = query, onText = {"),
        "{text}"
    );
    assert!(
        text.contains(
            "bottomToolbarMode = (if (reel) BottomToolbarMode__docked else BottomToolbarMode__tabs)"
        ),
        "{text}"
    );
    assert!(text.contains("bottomToolbarMode = BottomToolbarMode__hidden"), "{text}");
    // A mode is not a view: no bar of the screen's own is drawn for it, and alone it draws no top toolbar.
    assert!(!text.contains("bottomToolbar = {"), "{text}");
    assert!(
        text.contains("ScreenChrome(topToolbar = null, bottomToolbarMode = BottomToolbarMode__search("),
        "{text}"
    );
}

#[test]
fn a_screens_own_bar_takes_the_tabs_place_unless_it_keeps_them() {
    let text = emit(
        "own",
        r#"public struct Chat: View {
  let tabs: Bool
  var body: some View {
    Text("Chat").bottomToolbar(Text("Composer"), { keyboard: "follow", tabs: tabs })
  }
}
public struct Compose: View {
  var body: some View {
    Text("Compose").bottomToolbar { Text("Publish") }
  }
}
"#,
    );
    assert!(text.contains("bottomToolbarTabs = tabs"), "{text}");
    assert!(text.contains("ScreenChrome(topToolbar = null, bottomToolbar = {"), "{text}");
    assert!(!text.contains("replacesBottomBar"), "{text}");
}

#[test]
fn replaces_bottom_bar_is_gone_from_the_kotlin_side() {
    assert!(
        !read("src/kotlin.rs").contains("\"replacesBottomBar\""),
        "the emitter reads `.replacesBottomBar()` again"
    );
    for file in ["Chrome.kt", "Navigation.kt", "Sheets.kt", "BottomToolbar.kt"] {
        let source = runtime(file);
        assert!(!source.contains("replacesBottomBar"), "{file} speaks of `.replacesBottomBar()` again");
        assert!(!source.contains("LocalBarReplaced"), "{file} keeps a page's bar replacement again");
    }
}

/// A `public enum` or `public struct` of `stdlib/Bloom/Navigation.bloom`, its declaration to its closing brace.
fn stdlib_block(kind: &str, name: &str) -> String {
    let source = read("../../../stdlib/Bloom/Navigation.bloom");
    let start = source
        .find(&format!("public {kind} {name} {{"))
        .unwrap_or_else(|| panic!("{name} in Navigation.bloom"));
    let body = &source[start..];
    let end = body.find("\n}\n").expect("its end");
    body[..end].to_string()
}

#[test]
fn the_runtimes_mode_answers_for_the_standard_librarys() {
    let kinds: Vec<String> = stdlib_block("enum", "BottomToolbarKind")
        .lines()
        .filter_map(|l| l.trim().strip_prefix("case ").map(|c| c.trim().to_string()))
        .collect();
    let motion = runtime("BottomToolbarMotion.kt");
    let runtime_kinds = motion
        .split_once("enum class BottomToolbarKind { ")
        .and_then(|(_, rest)| rest.split_once(" }"))
        .map(|(cases, _)| cases.split(", ").map(str::to_string).collect::<Vec<_>>())
        .expect("BottomToolbarKind in BottomToolbarMotion.kt");
    assert_eq!(runtime_kinds, kinds);

    let mode = stdlib_block("struct", "BottomToolbarMode");
    let toolbar = runtime("BottomToolbar.kt");
    for line in mode.lines().map(str::trim) {
        if let Some(rest) = line.strip_prefix("public static var ") {
            let name = rest.split(':').next().unwrap().trim();
            assert!(
                toolbar.contains(&format!("val BottomToolbarMode__{name}: BottomToolbarMode")),
                "static `{name}`"
            );
        } else if let Some(rest) = line.strip_prefix("public static func ") {
            let name = rest.split('(').next().unwrap();
            assert!(toolbar.contains(&format!("fun BottomToolbarMode__{name}(")), "static `{name}(…)`");
        } else if let Some(rest) = line.strip_prefix("public func ") {
            let name = rest.split('(').next().unwrap();
            assert!(toolbar.contains(&format!("  fun {name}(")), "builder `.{name}(…)`");
        } else if let Some(rest) =
            line.strip_prefix("public var ").or_else(|| line.strip_prefix("public let "))
        {
            let name = rest.split(':').next().unwrap().trim();
            assert!(toolbar.contains(&format!("  val {name}: ")), "field `{name}`");
        }
    }
    // The statics' labels are the Bloom ones: the emitter writes `text = …, onText = …`.
    assert!(toolbar.contains(
        "fun BottomToolbarMode__reply(placeholder: String, text: String, onText: (String) -> Unit)"
    ));
    assert!(
        toolbar.contains(
            "fun BottomToolbarMode__search(prompt: String, text: String, onText: (String) -> Unit)"
        )
    );
}

#[test]
fn the_screen_chrome_tells_its_route_and_reads_the_foot_where_it_lays_out() {
    let chrome = runtime("Chrome.kt");
    let screen = chrome.split("fun ScreenChrome(").nth(1).expect("ScreenChrome");
    let signature = screen.split(") {").next().unwrap();
    assert!(signature.contains("bottomToolbarMode: BottomToolbarMode? = null,"), "{signature}");
    assert!(signature.contains("bottomToolbarTabs: Boolean = false,"), "{signature}");
    assert!(
        chrome.contains("ClaimBottomToolbar(bottomToolbarMode, ownBar = bottomToolbar != null, keepsTabs = bottomToolbarTabs)"),
        "the screen's chrome no longer tells its route what it asks of the toolbar"
    );
    // The room under a screen's own bar follows the toolbar's live inset as it is laid out, never a value read while composing.
    assert!(
        !chrome.contains("WindowInsets(bottom = outer.bottom)"),
        "the screen's bar stands above a composed foot again"
    );
    assert!(chrome.contains("outer.footPx(this) - bottomToolbarInsets.getBottom(this)"));
}

#[test]
fn the_stack_draws_one_toolbar_at_its_root_and_morphs_it() {
    let navigation = runtime("Navigation.kt");
    let chrome = runtime("Chrome.kt");
    // One toolbar: drawn by the stack after all its layers (over the pushed screens), and by a bar the app draws itself; never by the tab pages.
    assert_eq!(
        navigation.matches("FloatingBottomBar(").count(),
        2,
        "the stack and `BottomBar` each draw the one toolbar"
    );
    let pages = navigation
        .split("private fun <T : Any> TabPages(")
        .nth(1)
        .unwrap()
        .split("\nprivate fun barItem")
        .next()
        .unwrap();
    assert!(!pages.contains("FloatingBottomBar("), "the tab pages draw a bar of their own again");
    let stack = navigation
        .split("fun <T : Any> NavigationStack(")
        .nth(1)
        .unwrap()
        .split("\nfun <T : Any> TabContent")
        .next()
        .unwrap();
    let overlay = stack.find("SharedElementOverlay(shared").expect("the shared views' overlay");
    let toolbar = stack
        .find("StackToolbar(nav, tabs, action, tabBarStyle, toolbar, tabsChrome")
        .expect("the stack's toolbar");
    assert!(
        toolbar > overlay,
        "the toolbar is composed before the stack's screens: it would read their mode a frame late"
    );
    assert!(
        stack.contains("LocalBottomToolbarInset provides toolbar.inset"),
        "the stack does not publish the toolbar's live inset"
    );
    // The morph: one island whose faces crossfade on one transition, the toolbar's own motion.
    let bar = chrome
        .split("fun FloatingBottomBar(")
        .nth(1)
        .unwrap()
        .split("\ninternal object BottomToolbarMotionSpec")
        .next()
        .unwrap();
    assert!(
        bar.contains("updateTransition(face, label = \"bottom toolbar face\")"),
        "the faces no longer crossfade on one transition"
    );
    assert!(bar.contains(".bloomGlass(GlassValue.regular, round)"), "the island is not the one glass");
    assert!(
        bar.contains("liveMode?.invoke() ?: mode"),
        "the toolbar no longer reads the mode as it is laid out"
    );
    // A page's foot is the toolbar's live inset, a reel's (`.docked`) too: the docked tabs never fold, so it is their resting room.
    assert!(navigation.contains(
        "internal fun pageFoot(inset: BottomToolbarInset, density: androidx.compose.ui.unit.Density): Int = inset.px(density)"
    ));
    assert!(!navigation.contains("overlayRest"), "a page's foot reads a resting room of its own again");
    assert!(
        bar.contains("val away = islandFolded(folded, bare, face, kind)"),
        "the island folds without asking whether the mode is docked"
    );
}

#[test]
fn full_screen_presentations_hide_the_toolbar() {
    let sheets = runtime("Sheets.kt");
    assert!(
        sheets.contains("HidesBottomToolbar(fullScreen && open)"),
        "a full-screen sheet (the stories viewer)"
    );
    assert!(runtime("Gallery.kt").contains("HidesBottomToolbar(up = true)"), "the media viewer");
    assert!(runtime("VideoControls.kt").contains("HidesBottomToolbar(up = true)"), "a video in full screen");
    // Hidden from the presenting composition, before the sheet's own window: the toolbar belongs to the window under it.
    let hide = sheets.find("HidesBottomToolbar(fullScreen && open)").unwrap();
    assert!(sheets[hide..].contains("  Dialog(\n"), "the sheet's window comes after it");
    // A screen in a sheet does not speak for the app's toolbar under it.
    assert!(sheets.contains("LocalScreenToolbarRequest provides null"));
}

#[test]
fn the_motion_is_the_contracts() {
    let motion = runtime("BottomToolbarMotion.kt");
    for (name, value) in [
        ("PILL", "48f"),
        ("PILL_INSET", "8f"),
        ("PILL_LIFT", "22f"),
        ("KEYBOARD_GAP", "12f"),
        ("AVATAR", "24f"),
        ("AVATAR_INSET", "12f"),
        ("MULTILINE_CORNER", "24f"),
        ("COMPANION", "48f"),
        ("COMPANION_GAP", "8f"),
        ("MAX_LINES", "4"),
        ("MOTION_MS", "250"),
        ("FADE_OUT_MS", "120"),
        ("FADE_IN_MS", "180"),
        ("FADE_IN_DELAY_MS", "70"),
    ] {
        assert!(motion.contains(&format!("const val {name} = {value}\n")), "{name} is not {value}");
    }
    assert!(
        runtime("Chrome.kt").contains("CubicBezierEasing(0.2f, 0.8f, 0.2f, 1f)"),
        "the bar's motion is not cubic-bezier(0.2, 0.8, 0.2, 1)"
    );
    // The runtime embeds the new files (a runtime file left out of the list is never written into an app).
    let android = read("src/android.rs");
    assert!(android.contains("\"so/oxy/bloom/ui/BottomToolbar.kt\""));
    assert!(android.contains("\"so/oxy/bloom/ui/BottomToolbarMotion.kt\""));
}

/// `.stepsAsideForFullScreen()` (an `AppShell` corner): the runtime's modifier, which steps the layer aside while the screen in front
/// declares `.hidden` or a full-screen presentation is up, reading the toolbar's channel (`innerAsksNone`), never a list of routes.
#[test]
fn a_shells_layer_steps_aside_for_a_full_screen_route() {
    let text = emit(
        "corner",
        "public struct Corner: View {\n  var body: some View {\n    Text(\"Scan to get the app\").stepsAsideForFullScreen()\n  }\n}\n",
    );
    assert!(text.contains(".bloomStepsAsideForFullScreen()"), "{text}");
    let toolbar = runtime("BottomToolbar.kt");
    assert!(toolbar.contains("fun Modifier.bloomStepsAsideForFullScreen(): Modifier = composed {"));
    assert!(toolbar.contains("host.innerAsksNone()"));
}
