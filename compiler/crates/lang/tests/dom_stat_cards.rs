//! BloomUI's stat cards and usage card (`ui/Sources/StatCards`, `ui/Sources/UsageCard`) drawn on the DOM with no B0960. Both are
//! composed of Bloom's nodes over the chart cards (`ui/Sources/ChartCards`): a stat card is a `Card` of stacks, an `Icon` tile and the
//! chart cards' delta chip, its grid one `Grid(…).fixedColumns(n)` per window shown by a breakpoint variant; the usage card's bar is a
//! `Meter` per bucket in a clipped `ZStack`, its rows stacks under the theme's wash, its plan's limits `Meter`s and its link Bloom's
//! `Button`. All in flow: no offset, margin, absolute box or stacking order.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const UI: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources");

/// The three modules as BloomUI declares them, copied into a package of their own (one for each file: the tests run side by side).
fn package(file: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-stat-cards").join(file);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"ChartCards\"),\n    .module(\"StatCards\", dependencies: [\"ChartCards\"]),\n    .module(\"UsageCard\", dependencies: [\"ChartCards\"]),\n  ]\n)\n",
    )
    .unwrap();
    for module in ["ChartCards", "StatCards", "UsageCard"] {
        let to = root.join("Sources").join(module);
        std::fs::create_dir_all(&to).unwrap();
        for file in std::fs::read_dir(Path::new(UI).join(module)).unwrap() {
            let file = file.unwrap().path();
            std::fs::copy(&file, to.join(file.file_name().unwrap())).unwrap();
        }
    }
    root
}

/// One file of a module compiled for the web, on a thread with a main thread's stack (the checker recurses deep on a long file).
fn compiled(module: &str, file: &str) -> bloom_lang::Output {
    let path = package(file).join("Sources").join(module).join(file);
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
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
        assert!(!out.code.contains(out_of_flow), "{file} {out_of_flow}: {}", out.code);
    }
}

#[test]
fn the_stat_cards_are_a_grid_per_window_of_blooms_cards_in_flow() {
    let out = compiled("StatCards", "StatCards.bloom");
    in_flow("StatCards.bloom", &out);
    assert!(out.code.contains("export function StatCards("), "{}", out.code);
    assert!(out.code.contains("export function StatCard("), "{}", out.code);
    // One grid per window, shown only in its own: equal columns, every card as tall as its row.
    assert!(out.code.contains("Grid("), "{}", out.code);
    assert!(out.code.contains("m$fixedColumns("), "{}", out.code);
    assert!(out.code.contains("m$stretchItems("), "{}", out.code);
    for breakpoint in ["\"sm\"", "\"lg\"", "\"xl\""] {
        assert!(out.code.contains(breakpoint), "{breakpoint}: {}", out.code);
    }
    // The card, the chart cards' delta chip, the footer band on the wash and the info glyph's tooltip.
    assert!(out.code.contains("Card("), "{}", out.code);
    assert!(out.code.contains("ChartDeltaChip("), "{}", out.code);
    assert!(out.code.contains("\"wash\""), "{}", out.code);
    assert!(out.code.contains("m$help("), "{}", out.code);
    let layout = compiled("StatCards", "StatCardsLayout.bloom");
    in_flow("StatCardsLayout.bloom", &layout);
}

#[test]
fn the_usage_card_draws_its_bar_rows_and_limits_with_blooms_nodes_in_flow() {
    let out = compiled("UsageCard", "UsageCard.bloom");
    in_flow("UsageCard.bloom", &out);
    assert!(out.code.contains("export function UsageCard("), "{}", out.code);
    // The bar: one Meter whose fill is the buckets' shares (`.segments`), no stack of layers; the limits' Meters; the rows under the
    // theme's wash.
    assert!(out.code.contains("Meter("), "{}", out.code);
    assert!(out.code.contains("m$segments("), "{}", out.code);
    assert!(!out.code.contains("ZStack("), "{}", out.code);
    assert!(out.code.contains("m$hoverHighlight("), "{}", out.code);
    // The plan link is Bloom's Button.
    assert!(out.code.contains("Button("), "{}", out.code);
    let format = compiled("UsageCard", "UsageFormat.bloom");
    in_flow("UsageFormat.bloom", &format);
}
