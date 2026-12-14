//! BloomUI's chart cards (`ui/Sources/ChartCards`) drawn on the DOM with no B0960. `BarListCard` is composed of Bloom's nodes: a
//! `Card`, the underline `Tabs` without their own baseline (the header row draws the rule), a `Meter` behind each row's label and
//! value at the chart series' colour, a `LinearGradient` fading the collapsed list and Bloom's `Button` to show the rest. The area and
//! tokens cards are composed around the language's `ChartPlot`, their axes' labels and legend in stacks beside and under it. All in
//! flow: no offset, margin, absolute box or stacking order.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MODULE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources/ChartCards");

/// The ChartCards module as BloomUI declares it, copied into a package of its own (one for each file: the tests run side by side).
fn package(file: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-chart-cards").join(file);
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/ChartCards");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"ChartCards\"),\n  ]\n)\n",
    )
    .unwrap();
    for file in std::fs::read_dir(MODULE).unwrap() {
        let file = file.unwrap().path();
        std::fs::copy(&file, module.join(file.file_name().unwrap())).unwrap();
    }
    root
}

/// One file of the module compiled for the web, on a thread with a main thread's stack (the checker recurses deep on a long file).
fn compiled(file: &str) -> bloom_lang::Output {
    let path = package(file).join("Sources/ChartCards").join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || compile(&source, &path.to_string_lossy(), &options))
        .unwrap()
        .join()
        .unwrap()
}

#[test]
fn the_bar_list_card_is_composed_of_blooms_nodes_in_flow() {
    let out = compiled("BarListCard.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("export function BarListCard("), "{}", out.code);
    // The tabs without their baseline, a Meter per row at the series' colour (14%, its emphasis at 26% under the pointer).
    assert!(out.code.contains("m$separator("), "{}", out.code);
    assert!(out.code.contains("Meter("), "{}", out.code);
    assert!(out.code.contains("chart2/14"), "{}", out.code);
    assert!(out.code.contains("chart2Active/26"), "{}", out.code);
    assert!(out.code.contains("m$barCorner("), "{}", out.code);
    // The collapsed list's fade and Bloom's Button to show the rest.
    assert!(out.code.contains("LinearGradient("), "{}", out.code);
    assert!(out.code.contains("Button("), "{}", out.code);
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
        assert!(!out.code.contains(out_of_flow), "{out_of_flow}: {}", out.code);
    }
}

#[test]
fn the_area_and_tokens_cards_draw_with_the_chart_plot_in_flow() {
    for file in ["AreaChartCard.bloom", "TokensChartCard.bloom", "ChartParts.bloom"] {
        let out = compiled(file);
        assert!(out.diagnostics.is_empty(), "{file}: {:#?}", out.diagnostics);
        for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
            assert!(!out.code.contains(out_of_flow), "{file} {out_of_flow}: {}", out.code);
        }
    }
    let area = compiled("AreaChartCard.bloom");
    assert!(area.code.contains("export function AreaChartCard("), "{}", area.code);
    assert!(area.code.contains("ChartPlot("), "{}", area.code);
    assert!(area.code.contains("m$gridLines("), "{}", area.code);
    assert!(area.code.contains("Picker("), "{}", area.code);
    let tokens = compiled("TokensChartCard.bloom");
    assert!(tokens.code.contains("m$palette("), "{}", tokens.code);
    assert!(tokens.code.contains("m$style("), "{}", tokens.code);
}

#[test]
fn the_numbers_are_plain_functions() {
    let out = compiled("ChartFormat.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for name in [
        "chartShareLabel",
        "chartGroupThousands",
        "barListTotal",
        "barListTop",
        "barListFraction",
        "barListVisibleCount",
    ] {
        assert!(out.code.contains(&format!("export function {name}(")), "{name}: {}", out.code);
    }
}

#[test]
fn the_scales_are_plain_functions() {
    let out = compiled("ChartScale.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for name in [
        "chartNiceTicks",
        "chartStack",
        "chartOverlap",
        "chartFraction",
        "chartAxisLabelIndices",
        "chartDeltaLabel",
    ] {
        assert!(out.code.contains(&format!("export function {name}(")), "{name}: {}", out.code);
    }
}
