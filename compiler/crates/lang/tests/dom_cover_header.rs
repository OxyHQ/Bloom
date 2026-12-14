//! BloomUI's `CoverHeader` (`ui/Sources/CoverHeader`): a profile's cover band with its content over the band's lower edge,
//! written in `.bloom` and drawn on the DOM with no B0960. The overlap is two layers of one `ZStack` from its top (the band at its
//! height, the content column starting where the overlap begins), never an offset, a margin or an absolute box; the avatar's
//! gap is cut out of the band (`.cutout`), never painted.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const COVER: &str = include_str!("../../../../ui/Sources/CoverHeader/CoverHeader.bloom");

fn package() -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-cover-header");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/CoverHeader")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [.module(\"CoverHeader\")]\n)\n",
    )
    .unwrap();
    std::fs::write(root.join("Sources/CoverHeader/CoverHeader.bloom"), COVER).unwrap();
    root
}

#[test]
fn the_cover_header_draws_on_the_dom_as_two_layers_of_one_stack() {
    let path = package().join("Sources/CoverHeader/CoverHeader.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(COVER, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // The band first, then the content column padded down to where the band's overlap begins, both from the stack's top.
    let view = &out.code[out.code.find("export function CoverHeader(").expect(&out.code)..];
    let band = view.find("CoverBand(").expect(&out.code);
    let column = view.find("\"top\", $r(() => inset())").expect(&out.code);
    assert!(view.contains("const inset = $derive(() => coverHeaderInset("), "{}", out.code);
    assert!(view.contains("[() => m$cutout(m$frame(CoverBand("), "{}", out.code);
    assert!(view.contains("() => m$frame(CoverBand("), "{}", out.code);
    // With a cutout, the avatar's box is cut out of the band where the content puts it: `leading` in, its top at the inset,
    // following its collapse; never a ring painted round the avatar.
    assert!(
        view.contains("x: $t0$().leading + ($t0$().diameter / 2.0), y: inset() + ($t0$().diameter / 2.0)"),
        "{}",
        out.code
    );
    assert!(band < column, "{}", out.code);
    assert!(out.code.contains("\"top-leading\""), "{}", out.code);
    // The photo fills the band, cropped; with none the band is the popover fill; the actions sit at its bottom-trailing corner.
    assert!(out.code.contains("m$contentFit(Image("), "{}", out.code);
    assert!(out.code.contains("\"popover\""), "{}", out.code);
    assert!(out.code.contains("\"bottom-trailing\""), "{}", out.code);
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
        assert!(!out.code.contains(out_of_flow), "{out_of_flow}: {}", out.code);
    }
}
