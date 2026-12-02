//! `Sparkline` is imported from `/stat-bar`, never `/chart-cards`: a trend row on an app's first
//! page carries Bloom's sparkline alone, not every chart card (`@oxy.so/bloom/chart-cards`'s
//! index), which an app defers to the chunk that draws its cards.

use bloom_lang::{Options, compile};

#[test]
fn a_sparkline_is_imported_without_the_chart_cards() {
    let source = "public struct Trend: View {\n  let points: [Double]\n  var body: some View {\n    HStack {\n      Text(\"#bloom\")\n      Sparkline(points).tint(.positive)\n    }\n  }\n}\n";
    let out = compile(source, "Trend.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(
        out.code.contains("import { Sparkline } from \"@oxy.so/bloom-language/stat-bar\";"),
        "{}",
        out.code
    );
    assert!(!out.code.contains("/chart-cards"), "{}", out.code);
}
