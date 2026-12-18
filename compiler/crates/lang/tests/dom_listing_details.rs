//! BloomUI's listing page (`ui/Sources/ListingDetails`, `ListingActions`, `PropertyInsights`, `RatingSummary`) drawn on the DOM with no
//! B0960. Each is composed of Bloom's nodes: the header's stacks with its star and Bloom's Buttons, the photo grid's clipped stacks
//! of `Image`s (a `Pager` below its window) with its button and counter laid over it, the host's `Card` and `Avatar`, the action cards'
//! `Card` with `Badge`s and full-width Buttons, the calculator's `TextField`s, `Slider`, `Segmented` and `MeterRing`, the estimate's
//! segmented `Meter` and its `Chip`, the bars' `Meter`s. All in flow: no offset, margin, absolute box or stacking order.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const UI: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources");
const MODULES: [&str; 4] = ["ListingDetails", "ListingActions", "PropertyInsights", "RatingSummary"];

/// The modules as BloomUI declares them, copied into a package of their own (one for each file: the tests run side by side).
fn package(file: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-listing-details").join(file);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"ListingDetails\"),\n    .module(\"ListingActions\"),\n    .module(\"PropertyInsights\"),\n    .module(\"RatingSummary\"),\n  ]\n)\n",
    )
    .unwrap();
    for module in MODULES {
        let to = root.join("Sources").join(module);
        std::fs::create_dir_all(&to).unwrap();
        for file in std::fs::read_dir(Path::new(UI).join(module)).unwrap() {
            let file = file.unwrap().path();
            if file.file_name().is_some_and(|n| n == "Module.bloom") {
                continue;
            }
            std::fs::copy(&file, to.join(file.file_name().unwrap())).unwrap();
        }
    }
    root
}

/// One file of a module compiled for the web, on a thread with a main thread's stack (the checker recurses deep on a long file).
fn compiled(module: &str, file: &str) -> bloom_lang::Output {
    let path = package(&format!("{module}-{file}")).join("Sources").join(module).join(file);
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
fn every_file_of_the_listing_page_compiles_in_flow() {
    for module in MODULES {
        for file in std::fs::read_dir(Path::new(UI).join(module)).unwrap() {
            let name = file.unwrap().file_name().to_string_lossy().to_string();
            // The module's declaration (`Module.bloom`) is no source of views.
            if name == "Module.bloom" {
                continue;
            }
            let out = compiled(module, &name);
            in_flow(&name, &out);
        }
    }
}

#[test]
fn the_photo_grid_is_a_grid_from_its_window_and_a_pager_below_it() {
    let out = compiled("ListingDetails", "ListingPhotoGrid.bloom");
    assert!(out.code.contains("export function ListingPhotoGrid("), "{}", out.code);
    assert!(out.code.contains("PagerPages"), "{}", out.code);
    assert!(out.code.contains("Image("), "{}", out.code);
    assert!(out.code.contains("m$overlay("), "{}", out.code);
    assert!(out.code.contains("\"md\""), "{}", out.code);
}

#[test]
fn the_action_cards_are_blooms_card_with_no_shadow() {
    let out = compiled("ListingActions", "ActionCard.bloom");
    assert!(out.code.contains("Card("), "{}", out.code);
    assert!(out.code.contains("m$elevation(") && out.code.contains("m$outline("), "{}", out.code);
    let calculator = compiled("ListingActions", "MortgageCalculator.bloom");
    for node in ["TextField(", "Slider(", "Segmented(", "MeterRing("] {
        assert!(calculator.code.contains(node), "{node}: {}", calculator.code);
    }
}

#[test]
fn the_estimate_bar_is_one_segmented_meter() {
    let out = compiled("PropertyInsights", "PriceEstimate.bloom");
    assert!(out.code.contains("Meter("), "{}", out.code);
    assert!(out.code.contains("m$segments("), "{}", out.code);
    assert!(out.code.contains("Chip("), "{}", out.code);
}
