//! BloomUI's tenancy cards (`ui/Sources/Tenancy`) drawn on the DOM with no B0960: the lease card, the rent payments, the documents,
//! the timeline and the repair card are Bloom's `Card`, stacks, `Text`, `Badge`, `Avatar`, `Meter`, `Icon`, `Image`, `Button` and
//! `ScrollArea`, their two layouts one per window shown by a breakpoint variant. All in flow: no offset, margin, absolute box,
//! stacking order or shadow.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const UI: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources");

/// The module as BloomUI declares it, copied into a package of its own (one for each file: the tests run side by side).
fn package(file: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-tenancy").join(file);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Tenancy\"),\n  ]\n)\n",
    )
    .unwrap();
    let to = root.join("Sources").join("Tenancy");
    std::fs::create_dir_all(&to).unwrap();
    for file in std::fs::read_dir(Path::new(UI).join("Tenancy")).unwrap() {
        let file = file.unwrap().path();
        std::fs::copy(&file, to.join(file.file_name().unwrap())).unwrap();
    }
    root
}

/// One file of the module compiled for the web, on a thread with a main thread's stack (the checker recurses deep on a long file).
fn compiled(file: &str) -> bloom_lang::Output {
    let path = package(file).join("Sources").join("Tenancy").join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || compile(&source, &path.to_string_lossy(), &options))
        .unwrap()
        .join()
        .unwrap()
}

fn in_flow(file: &str, out: &bloom_lang::Output) {
    assert!(out.diagnostics.is_empty(), "{file}: {:#?}", out.diagnostics);
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin", "m$shadow"] {
        assert!(!out.code.contains(out_of_flow), "{file} {out_of_flow}: {}", out.code);
    }
}

#[test]
fn the_lease_card_is_a_card_of_stacks_with_its_figures_per_window() {
    let out = compiled("LeaseSummaryCard.bloom");
    in_flow("LeaseSummaryCard.bloom", &out);
    assert!(out.code.contains("export function LeaseSummaryCard("), "{}", out.code);
    // The elapsed share is Bloom's Meter, each party Bloom's Avatar; the figures' row and list, each shown in its window.
    assert!(out.code.contains("Meter("), "{}", out.code);
    assert!(out.code.contains("Avatar("), "{}", out.code);
    assert!(out.code.contains("\"sm\""), "{}", out.code);
}

#[test]
fn the_payments_documents_timeline_and_repair_draw_with_blooms_nodes_in_flow() {
    for (file, view) in [
        ("RentPaymentList.bloom", "RentPaymentList"),
        ("DocumentList.bloom", "DocumentList"),
        ("TenancyTimeline.bloom", "TenancyTimeline"),
        ("MaintenanceRequestCard.bloom", "MaintenanceRequestCard"),
    ] {
        let out = compiled(file);
        in_flow(file, &out);
        assert!(out.code.contains(&format!("export function {view}(")), "{file}: {}", out.code);
    }
    // The statuses are Bloom's Badge, the buttons Bloom's Button, every card Bloom's Card.
    let parts = compiled("TenancyParts.bloom");
    in_flow("TenancyParts.bloom", &parts);
    assert!(parts.code.contains("Badge("), "{}", parts.code);
    assert!(parts.code.contains("Card("), "{}", parts.code);
    let model = compiled("TenancyModel.bloom");
    in_flow("TenancyModel.bloom", &model);
}
