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
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom-app-shell").join(name);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/Shell")).unwrap();
    std::fs::create_dir_all(root.join("Sources/Deck")).unwrap();
    // The shell draws the Deck as its first panel's neighbour (`import Deck`): the two modules, as BloomUI declares them.
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Shell\", dependencies: [\"Deck\"]),\n    .module(\"Deck\"),\n  ]\n)\n",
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
    // The side columns (bounded, sticky, the framed context card bounded and in the document, and the document's context column beside framed
    // panels, with its protected zone, and beside flat ones) are hidden, and shown again from `lg`; the bar is hidden from it. The Deck is not
    // hidden by a variant: below `lg` it is never made, and neither is the top toolbar below `md`.
    assert_eq!(out.code.matches("(v) => v.hidden(false))").count(), 6, "{}", out.code);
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
    // the app's binding is the shell's state; the compact page is the document, so only the bounded shell of a split or a Deck, and the layout under a
    // top toolbar (its compact and its standard form), carry the id the page's rules read
    assert_eq!(out.code.matches("m$navOpen(").count(), 2, "{}", out.code);
    // (each written out in the body, never through a function: a function is a region on the DOM)
    assert_eq!(out.code.matches("\"app-shell-bounded\"").count(), 3, "{}", out.code);
    // the compact window is chosen by one condition, and the overlay drawer is a different value of the same option, not another reveal
    assert!(!out.code.contains("app-shell-reveal"), "{}", out.code);
}

/// `topBar` (Accounts' toolbar across the window): from `md` (the window's width, read when the page starts, nothing measured) the first row of a
/// column as tall as the window (`app-shell-top-bar-frame`), the shell bounded under it (`app-shell-bounded`, in both its forms): the toolbar never
/// moves because nothing scrolls the page, the sidebar is the room under it. Pure flow: never sticky or stacked. Below `md` it is never made and
/// the shell is its layout alone.
#[test]
fn the_top_bar_heads_a_window_high_column_from_md() {
    let root = package("top-bar");
    let path = root.join("Sources/Shell/AppShell.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compiled(path, options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert_eq!(out.code.matches("\"app-shell-top-bar\"").count(), 1, "{}", out.code);
    assert_eq!(out.code.matches("\"app-shell-top-bar-frame\"").count(), 1, "{}", out.code);
    let at = out.code.find("\"app-shell-top-bar\"").unwrap();
    let frame = out.code.find("\"app-shell-top-bar-frame\"").unwrap();
    let column = &out.code[at..frame];
    assert_eq!(
        column.matches("\"app-shell-bounded\"").count(),
        2,
        "the layout under the bar is not bounded: {column}"
    );
    // Drawn only from md: the body's branch asks `topBarShown()`, which reads the window's width (a media query on the web).
    let branch = out
        .code
        .find("(topBarShown()))")
        .unwrap_or_else(|| panic!("the top bar is not drawn from md: {}", out.code));
    assert!(out.code.contains("fits(viewport$observed(), 768"), "{}", out.code);
    let around = &out.code[branch..frame];
    assert!(!around.contains("m$hidden("), "the top bar is drawn and hidden: {around}");
    assert!(!around.contains("m$sticky("), "the top bar is pinned: {around}");
    assert!(!around.contains("m$zIndex("), "the top bar is stacked: {around}");
    // The page's rules: the column is the window's height, and the bounded shell in it the room under the bar, never the window's height again.
    let css = include_str!("../../../../runtime/web/src/nodes.css");
    let rule = css
        .split("/*needs:app-shell-top-bar-frame*/")
        .nth(1)
        .and_then(|r| r.split("/*end*/").next())
        .unwrap_or_default();
    assert!(rule.contains("height: 100dvh;") && rule.contains("max-height: 100dvh;"), "{rule}");
    assert!(
        rule.contains("> [data-bl-id=\"app-shell-bounded\"]")
            && rule.contains("flex: 1 1 0;")
            && rule.contains("max-height: none;"),
        "{rule}"
    );
    // Flow only: no position (sticky, absolute) and no stacking.
    assert!(!rule.contains("position:") && !rule.contains("z-index:"), "{rule}");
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
