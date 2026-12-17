//! BloomUI's `Sidebar` (`ui/Sources/Sidebar`): a destination with an address (`SidebarNavItem.href`), in the docked panel and
//! in the rail, and the logo's (`SidebarLogo.href`), are links on the DOM that say what a link says; one without an address is the button it was.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const SIDEBAR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources/Sidebar");

/// The Sidebar module as BloomUI declares it, copied into a package of its own for each call: the tests run side by side, and two
/// of them compile the same file (one named after the file alone had a test delete the other's copy as it compiled it: `cannot find
/// type SidebarNavItem` in CI).
fn package(file: &str) -> PathBuf {
    static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let next = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
        .join("dom-sidebar")
        .join(format!("{file}-{next}"));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Sidebar");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Sidebar\"),\n  ]\n)\n",
    )
    .unwrap();
    for file in std::fs::read_dir(SIDEBAR).unwrap() {
        let file = file.unwrap().path();
        std::fs::copy(&file, module.join(file.file_name().unwrap())).unwrap();
    }
    root
}

/// One file of the module compiled on a thread with a main thread's stack (the checker recurses deep on a long file).
fn compiled(file: &str) -> bloom_lang::Output {
    let path = package(file).join("Sources/Sidebar").join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || compile(&source, &path.to_string_lossy(), &options))
        .unwrap()
        .join()
        .unwrap()
}

/// A row with an address is `m$link(row, address)` described by its label and state; without one it is the row, a button, so described.
fn assert_row_is_a_link_or_a_button(code: &str) {
    assert!(code.contains("m$link(row()"), "{code}");
    assert!(code.contains("m$accessibilityState(m$label(m$link(row()"), "{code}");
    assert!(code.contains("m$role(row(), \"button\")"), "{code}");
}

#[test]
fn a_destination_with_an_address_is_a_link() {
    let out = compiled("SidebarItem.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert_row_is_a_link_or_a_button(&out.code);
}

#[test]
fn a_rail_destination_with_an_address_is_a_link() {
    let out = compiled("SidebarRail.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert_row_is_a_link_or_a_button(&out.code);
}

#[test]
fn the_logo_with_an_address_is_a_link() {
    let out = compiled("SidebarLogoView.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$label(m$link(mark()"), "{}", out.code);
    assert!(out.code.contains("m$role(mark(), \"button\")"), "{}", out.code);
}

/// Interaction states by role (`docs/interaction-states.mdx`): a destination is a row that asks for the hover and press layer (its tone the
/// popover, `nodes.css`), and the logo is a mark that takes none (the original's had only the keyboard's ring).
#[test]
fn a_destination_asks_for_the_interaction_states_and_the_logo_takes_none() {
    let item = compiled("SidebarItem.bloom");
    assert!(item.diagnostics.is_empty(), "{:#?}", item.diagnostics);
    assert!(item.code.contains("m$interactionStates(") && item.code.contains(", true)"), "{}", item.code);
    let logo = compiled("SidebarLogoView.bloom");
    assert!(logo.diagnostics.is_empty(), "{:#?}", logo.diagnostics);
    assert!(!logo.code.contains("m$interactionStates("), "{}", logo.code);
    assert!(!logo.code.contains("m$hoverHighlight("), "{}", logo.code);
}

/// The rounded surface is smaller than the badge's reach. The glyph must keep its own cell and
/// overflow the corner in both a panel row and the compact rail's indicator.
#[test]
fn sidebar_badges_are_outside_the_surface_clip() {
    for file in ["SidebarItem.bloom", "SidebarRail.bloom"] {
        let out = compiled(file);
        assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
        assert!(out.code.contains("m$clipped(m$corner("), "{file}: {}", out.code);
    }
}
