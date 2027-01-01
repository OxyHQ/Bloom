//! BloomUI's `AppShell` (`ui/Sources/AppShell`, docs/adr/0008): the one shell, written in `.bloom`, draws on
//! the DOM with no B0960, its columns, bar and drawer by `.when(.lg)` variants.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const SHELL: &str = include_str!("../../../../ui/Sources/AppShell/AppShell.bloom");
const DECK: &str = include_str!("../../../../ui/Sources/Deck/Deck.bloom");
/// The Deck's views, apart from its state (`Deck.bloom`).
const DECK_VIEW: &str = include_str!("../../../../ui/Sources/Deck/DeckView.bloom");

/// The shell compiled on a thread with a main thread's stack: the checker recurses deep on a long file and a test thread's 2 MiB is not enough in
/// a debug build (the build's pool and `bloom dev web`'s watcher have 8 MiB).
fn compiled(path: PathBuf, options: Options) -> bloom_lang::Output {
    std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || compile(SHELL, &path.to_string_lossy(), &options))
        .unwrap()
        .join()
        .unwrap()
}

fn package(name: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-app-shell").join(name);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/Shell")).unwrap();
    std::fs::create_dir_all(root.join("Sources/Deck")).unwrap();
    std::fs::create_dir_all(root.join("Sources/Sidebar")).unwrap();
    // The shell draws the Deck as its first panel's neighbour (`import Deck`): the two modules, as BloomUI declares them.
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Shell\", dependencies: [\"Deck\", \"Sidebar\"]),\n    .module(\"Deck\"),\n    .module(\"Sidebar\"),\n  ]\n)\n",
    )
    .unwrap();
    std::fs::write(root.join("Sources/Shell/AppShell.bloom"), SHELL).unwrap();
    // The module's other files (its primary action, its media dock), as BloomUI has them beside the shell.
    let module = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../ui/Sources/AppShell");
    for entry in std::fs::read_dir(&module).unwrap().flatten() {
        let file = entry.path();
        if file.extension().is_some_and(|e| e == "bloom")
            && file.file_name() != Some("AppShell.bloom".as_ref())
        {
            std::fs::copy(&file, root.join("Sources/Shell").join(file.file_name().unwrap())).unwrap();
        }
    }
    // Its menu button is the sidebar's (`SidebarMenuButton`, `import Sidebar`): that module, as BloomUI has it.
    let sidebar = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../ui/Sources/Sidebar");
    for entry in std::fs::read_dir(&sidebar).unwrap().flatten() {
        let file = entry.path();
        if file.extension().is_some_and(|e| e == "bloom") {
            std::fs::copy(&file, root.join("Sources/Sidebar").join(file.file_name().unwrap())).unwrap();
        }
    }
    std::fs::write(root.join("Sources/Deck/Deck.bloom"), DECK).unwrap();
    std::fs::write(root.join("Sources/Deck/DeckView.bloom"), DECK_VIEW).unwrap();
    root
}

#[test]
fn the_app_shell_draws_on_the_dom() {
    let root = package("shell");
    let path = root.join("Sources/Shell/AppShell.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compiled(path, options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // Only the bounded context column hides below lg. The bounded sidebar can
    // present a rail and must keep focus while its width changes. The sticky
    // column, both framed cards and both document columns still use lg.
    assert!(out.code.contains("$v(contextColumn) && (!viewport$observed().wide)"), "{}", out.code);
    assert_eq!(out.code.matches("(v) => v.hidden(false))").count(), 5, "{}", out.code);
    assert!(out.code.contains("\"app-shell-context-frame\""), "{}", out.code);
    assert!(out.code.contains("\"lg\", (v) => v.hidden())"), "{}", out.code);
    // One shell, two presentations: the style only changes the columns' widths and where they sit.
    assert!(out.code.contains("\"centered\""), "{}", out.code);
    // `.framed`: each panel a card, pinned in the document (`Card.pinned()`), a plain clipped box when bounded (`.pinned(false)`).
    assert!(out.code.contains("m$pinned(Card("), "{}", out.code);
    assert!(out.code.contains("m$pinned(Card(m$grow("), "{}", out.code);
}

/// The compact window's reveal drawer is the chat shell's base (`AiChatShell`), the one Gemies draws: the shell is a configuration of it, with the app's binding as its state, the
/// numbers of the drawer as the slots the DOM node reads, and the page as the document (the chat shell's document mode, Gemies' too: no bounded id on it). No second drawer.
#[test]
fn the_compact_window_is_the_chat_shells_reveal_drawer() {
    let root = package("reveal");
    let path = root.join("Sources/Shell/AppShell.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compiled(path, options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // both forms of the compact window (one sidebar for the drawer and the docked column; the drawer's sidebar and the rail) are `AiChatShell`
    assert_eq!(out.code.matches("AiChatShell(").count(), 2, "{}", out.code);
    // the app's numbers reach the node as its slots: the docked page's room (from 768) and the sidebars. The compact drawer takes no number: it is the same in every app.
    for slot in ["pageMaxWidth", "paneGap", "mobileSidebar", "railWidth"] {
        // a number the app may change is read where it is used (`get paneGap() {…}`), a fixed one is a field
        assert!(
            out.code.contains(&format!("get {slot}()")) || out.code.contains(&format!("{slot}:")),
            "the shell does not give AiChatShell `{slot}`: {}",
            out.code
        );
    }
    for slot in ["revealGap", "navInset", "navInsetBlock", "revealFramed"] {
        assert!(
            !out.code.contains(slot),
            "the drawer takes no number of the app's, `{slot}` came back: {}",
            out.code
        );
    }
    // Each compact shell binds the drawer and selects its scroll owner.
    // The other two bounded markers belong to the standalone window and its corner variant.
    assert_eq!(out.code.matches("m$navOpen(").count(), 2, "{}", out.code);
    assert_eq!(out.code.matches("m$id(m$navOpen(").count(), 2, "{}", out.code);
    assert_eq!(out.code.matches("\"app-shell-bounded\"").count(), 4, "{}", out.code);
    assert_eq!(out.code.matches("\"app-shell-document\"").count(), 2, "{}", out.code);
    assert_eq!(
        out.code
            .matches("m$id(m$frame(shell(screen()), { maxHeight: \"full\" }), \"app-shell-bounded\")")
            .count(),
        2,
        "{}",
        out.code
    );
    // the compact window is chosen by one condition, and the overlay drawer is a different value of the same option, not another reveal
    assert!(!out.code.contains("app-shell-reveal"), "{}", out.code);
}

/// BloomUI's `Deck` (ADR 0009): the row, a card for each panel at its width, the divider and the grip, with the panel's own history and toolbar controls.
#[test]
fn the_deck_draws_its_row_panels_dividers_and_grips() {
    let root = package("deck");
    let path = root.join("Sources/Deck/DeckView.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || compile(DECK_VIEW, &path.to_string_lossy(), &options))
        .unwrap()
        .join()
        .unwrap();
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for part in [
        "DeckRow(",
        "DeckPanel(",
        "DeckSeparator(",
        "DeckHandle(",
        "m$panelWidth(",
        "m$panelGrow(",
        "m$resizeRange(",
        "m$onResize(",
        "m$onMove(",
        "m$revealPanel(",
        "NavigationPanel(",
        "\"deckPanelActions\"",
    ] {
        assert!(out.code.contains(part), "{part}: {}", out.code);
    }
}

/// The corner (`corner`, BloomUI's `GetTheAppQR`) is a layer of one ZStack with the layout, at its bottom-trailing corner and sticky at its foot: flow, no fixed
/// box. Under it the bounded shell keeps its id on the shell itself, as it does alone.
#[test]
fn the_corner_is_a_sticky_layer_of_the_shells_cell() {
    let root = package("corner");
    let path = root.join("Sources/Shell/AppShell.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compiled(path, options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$sticky(m$spacing(VStack("), "{}", out.code);
    assert!(out.code.contains("\"app-shell-corner\""), "{}", out.code);
    assert!(out.code.contains("\"bottom-trailing\""), "{}", out.code);
    assert!(!out.code.contains("fixed"), "{}", out.code);
    assert!(!out.code.contains("$nodes($r(() => m$frame(shell("), "{}", out.code);
}

#[test]
fn a_screen_expands_its_own_panel_on_the_web() {
    let root = package("expand");
    let path = root.join("Sources/Shell/Catalog.bloom");
    let source = r#"public struct Catalog: View {
  public var body: some View {
    Text("Collection").expandedPanel(.main)
  }
}
"#;
    std::fs::write(&path, source).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains(r#"m$expandedPanel(Text("Collection"), "main")"#), "{}", out.code);
}

#[test]
fn the_deferred_decks_placeholder_gives_its_screen_the_same_card_and_width() {
    let root = package("placeholder");
    let path = root.join("Sources/Deck/DeckPlaceholder.bloom");
    let source = include_str!("../../../../ui/Sources/Deck/DeckPlaceholder.bloom");
    std::fs::write(&path, source).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for item in ["DeckRow(", "DeckPanel(", "DeckPart(", "m$panelWidth(", "m$panelGrow(", "m$deckGap("] {
        assert!(out.code.contains(item), "{item} is missing: {}", out.code);
    }
}

/// A screen's `.bottomToolbar(.reply(…))` (Mention's post page) has a place at every width (docs/toolbar-contract.md §10): where the shell draws
/// no bar, the main panel's foot holds it (`PanelReply`, `BottomBar().inPanel()`). Every form of the main panel (footer and action, footer, action,
/// neither) carries it, so a change to `ShellMain` that drops it from one form fails here, not on a wide window with no composer.
#[test]
fn the_main_panels_foot_holds_the_declared_reply_on_the_web() {
    let root = package("panel-reply");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let shell = compiled(root.join("Sources/Shell/AppShell.bloom"), options.clone());
    assert!(shell.diagnostics.is_empty(), "{:#?}", shell.diagnostics);
    // `ShellMain`: the three forms with a foot stand the reply first in it, and the bare form is `ShellBareMain` (the reply's foot alone).
    assert_eq!(shell.code.matches("PanelReply(").count(), 3, "{}", shell.code);
    assert!(shell.code.contains("ShellBareMain("), "{}", shell.code);

    let path = root.join("Sources/Shell/PanelReply.web.bloom");
    let source = include_str!("../../../../ui/Sources/AppShell/PanelReply.web.bloom");
    let reply = compile(source, &path.to_string_lossy(), &options);
    assert!(reply.diagnostics.is_empty(), "{:#?}", reply.diagnostics);
    // The panel form of the app's one bar, in each reach: from `lg` beside the columns, from `md` in the compact page, always with no app bar.
    assert_eq!(reply.code.matches("m$inPanel(BottomBar())").count(), 3, "{}", reply.code);
    assert!(reply.code.contains("\"lg\", (v) => v.hidden(false))"), "{}", reply.code);
    assert!(reply.code.contains("\"md\", (v) => v.hidden(false))"), "{}", reply.code);
    // The bare main panel's foot is the reply, in the panel's scope (the panel's bottom toolbar, never the page's).
    assert!(reply.code.contains("PanelReply("), "{}", reply.code);
    assert!(reply.code.contains("\"panel\""), "{}", reply.code);
}

/// `AppShell(menuButton: true)`: the shell gives its main screen's root toolbars the sidebar's menu button (`.rootToolbarLeading`, the environment the
/// DOM's top toolbar reads), opening `drawerOpen`, drawn below `md` under the reveal drawer and below `lg` under the overlay one: two `.when` variants,
/// media queries. Off, it gives none.
#[test]
fn the_shell_gives_its_root_screens_the_menu_button() {
    let root = package("menu");
    let path = root.join("Sources/Shell/AppShell.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compiled(path, options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("environmentValues.rootToolbarLeading"), "{}", out.code);
    assert!(out.code.contains("SidebarMenuButton"), "{}", out.code);
    assert!(out.code.contains("\"belowLg\""), "{}", out.code);
    // The menu button's own widths, in the sidebar's module.
    let button = root.join("Sources/Sidebar/SidebarMenuButton.bloom");
    let source = std::fs::read_to_string(&button).unwrap();
    let out = std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || {
            compile(
                &source,
                &button.to_string_lossy(),
                &Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() },
            )
        })
        .unwrap()
        .join()
        .unwrap();
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("\"md\", (v) => v.hidden())"), "{}", out.code);
    assert!(out.code.contains("\"lg\", (v) => v.hidden())"), "{}", out.code);
}

/// `.rootToolbarLeading { view }` written by an app around what its own `AiChatShell` holds (a trailing builder), and `none` on a screen inside: both
/// are the environment the DOM's top toolbar reads, provided around the chain, never a modifier of the view.
#[test]
fn a_root_toolbar_leading_is_the_environment_on_the_dom() {
    let root = package("leading");
    let path = root.join("Sources/Shell/Leading.bloom");
    let source = "public struct Leading: View {\n  var body: some View {\n    VStack {\n      Text(\"main\")\n      VStack { Text(\"player\") }.rootToolbarLeading(none)\n    }\n    .rootToolbarLeading { Text(\"menu\") }\n  }\n}\n";
    std::fs::write(&path, source).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert_eq!(out.code.matches("environmentValues.rootToolbarLeading").count(), 2, "{}", out.code);
    assert!(!out.code.contains("m$rootToolbarLeading"), "{}", out.code);
}

/// `.replacesRootToolbarLeading(active) { view }`: the same environment value, the screen's view while `active` and otherwise the shell's,
/// read where the value is made (`$env` outside the chain), a getter the root screens' toolbars follow; never a modifier of the view.
#[test]
fn a_state_replaces_the_root_toolbar_leading_on_the_dom() {
    let root = package("replaces-leading");
    let path = root.join("Sources/Shell/Leading.bloom");
    let source = "public struct Leading: View {\n  @State private var selecting = false\n  var body: some View {\n    VStack { Text(\"chats\") }\n    .replacesRootToolbarLeading(selecting) { Text(\"close\").onPress { selecting = false } }\n  }\n}\n";
    std::fs::write(&path, source).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(!out.code.contains("m$replacesRootToolbarLeading"), "{}", out.code);
    assert!(out.code.contains("((outer) => $r(() => ($v("), "{}", out.code);
    assert!(out.code.contains(" : $v(outer))))($env(environmentValues.rootToolbarLeading))"), "{}", out.code);
}

/// `.rootToolbarTrailing { view }` (an app's notification bell at the end of every screen's toolbar) and `none` on a screen inside: the environment the
/// DOM's top toolbar reads, provided around the chain, never a modifier of the view.
#[test]
fn a_root_toolbar_trailing_is_the_environment_on_the_dom() {
    let root = package("trailing");
    let path = root.join("Sources/Shell/Trailing.bloom");
    let source = "public struct Trailing: View {\n  var body: some View {\n    VStack {\n      Text(\"main\")\n      VStack { Text(\"player\") }.rootToolbarTrailing(none)\n    }\n    .rootToolbarTrailing { Text(\"bell\") }\n  }\n}\n";
    std::fs::write(&path, source).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert_eq!(out.code.matches("environmentValues.rootToolbarTrailing").count(), 2, "{}", out.code);
    assert!(!out.code.contains("m$rootToolbarTrailing"), "{}", out.code);
}
