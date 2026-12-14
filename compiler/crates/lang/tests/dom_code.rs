//! BloomUI's code views (`ui/Sources/Code`) drawn on the DOM with no B0960. `CodeLines` is a row per line of Bloom's `Text`: the
//! line's number kept out of a selection, then the line's tokens as runs of one selectable text, each in its token's colour role;
//! unwrapped, the lines scroll sideways in a `ScrollArea`. `CodeBlock` is the card (the card fill, the input stroke, a 16 corner)
//! with its header and Bloom's `Button` to copy. All in flow: no offset, margin, absolute box or stacking order.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MODULE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources/Code");

/// The Code module as BloomUI declares it, copied into a package of its own (one for each file: the tests run side by side).
fn package(file: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-code").join(file);
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Code");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Code\"),\n  ]\n)\n",
    )
    .unwrap();
    for file in std::fs::read_dir(MODULE).unwrap() {
        let file = file.unwrap().path();
        std::fs::copy(&file, module.join(file.file_name().unwrap())).unwrap();
    }
    root
}

fn compiled(file: &str) -> bloom_lang::Output {
    let path = package(file).join("Sources/Code").join(file);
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
fn the_code_views_are_blooms_texts_and_buttons_in_flow() {
    let out = compiled("Code.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for view in ["function Code(", "function CodeLines(", "function Pre(", "function CodeBlock("] {
        assert!(out.code.contains(view), "{view}: {}", out.code);
    }
    // A line's number out of a selection, its code selectable; the unwrapped lines scroll sideways.
    assert!(out.code.contains("m$selectable("), "{}", out.code);
    assert!(out.code.contains("ScrollArea("), "{}", out.code);
    assert!(out.code.contains("m$axis("), "{}", out.code);
    // The copy button is Bloom's Button, and the card has no shadow.
    assert!(out.code.contains("Button("), "{}", out.code);
    assert!(!out.code.contains("m$shadow"), "{}", out.code);
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
        assert!(!out.code.contains(out_of_flow), "{out_of_flow}: {}", out.code);
    }
}

#[test]
fn the_tokenizer_compiles_for_the_web() {
    let out = compiled("CodeTokens.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("tokenizeCode"), "{}", out.code);
}
