//! BloomUI's `AppShell` (`packages/bloom-ui/Sources/AppShell`, docs/adr/0006): the one shell, written in `.bloom`, draws on
//! the DOM with no B0960, its columns, bar and drawer by `.when(.lg)` variants.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

const SHELL: &str = include_str!("../../../../bloom-ui/Sources/AppShell/AppShell.bloom");

fn package(name: &str) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom-app-shell").join(name);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/Shell")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Shell\"),\n  ]\n)\n",
    )
    .unwrap();
    std::fs::write(root.join("Sources/Shell/AppShell.bloom"), SHELL).unwrap();
    root
}

#[test]
fn the_app_shell_draws_on_the_dom() {
    let root = package("shell");
    let path = root.join("Sources/Shell/AppShell.bloom");
    let options =
        Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(SHELL, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // The side columns (bounded, sticky, and the framed context card) are hidden, and shown again from `lg`; the bar is hidden from it.
    assert_eq!(out.code.matches("(v) => v.hidden(false))").count(), 4, "{}", out.code);
    assert!(out.code.contains("\"lg\", (v) => v.hidden())"), "{}", out.code);
    // One shell, two presentations: the style only changes the columns' widths and where they sit.
    assert!(out.code.contains("\"centered\""), "{}", out.code);
    // `.framed`: each panel a card, pinned in the document (`Card.pinned()`), a plain clipped box when bounded (`.pinned(false)`).
    assert!(out.code.contains("m$pinned(Card("), "{}", out.code);
    assert!(out.code.contains("m$pinned(Card(m$grow("), "{}", out.code);
}
