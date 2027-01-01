//! BloomUI's `AppShellPanels` (`ui/Sources/AppShell/AppShellPanels.bloom`) drawn on the DOM with no B0960: the list, the language's
//! `ResizeHandle` with its drag's start and end and its keyboard nudge, and the detail, each panel shown by the window's breakpoint (`.when(.lg)`)
//! and the list at the width it is dragged to. All in flow: no offset, margin, absolute box or stacking order.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const FILE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources/AppShell/AppShellPanels.bloom");

/// The file as BloomUI declares it, in a package of its own.
fn package() -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-app-shell-panels");
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/AppShell");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"AppShell\"),\n  ]\n)\n",
    )
    .unwrap();
    std::fs::copy(FILE, module.join("AppShellPanels.bloom")).unwrap();
    root
}

#[test]
fn the_split_is_a_list_a_resize_handle_and_a_detail_in_flow() {
    let path = package().join("Sources/AppShell/AppShellPanels.bloom");
    let source = std::fs::read_to_string(&path).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || compile(&source, &path.to_string_lossy(), &options))
        .unwrap()
        .join()
        .unwrap();
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("export function AppShellPanels("), "{}", out.code);
    // The width class and the measured workspace both govern the split. Keep the
    // responsive branches in the emitted code alongside the in-flow resize handle.
    for drawn in [
        "ResizeHandle(",
        "m$onResizeStart(",
        "m$onResizeEnd(",
        "m$onNudge(",
        "m$hidden(",
        "m$onLayout(",
        ".wide",
        "PanelResize$fits(",
        "PanelResize$current(resize(), room())",
        "props.onSplitChange?.(split())",
    ] {
        assert!(out.code.contains(drawn), "{drawn}: {}", out.code);
    }
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
        assert!(!out.code.contains(out_of_flow), "{out_of_flow}: {}", out.code);
    }
}
