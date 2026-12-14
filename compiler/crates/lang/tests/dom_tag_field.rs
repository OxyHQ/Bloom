//! BloomUI's `TagField` (`ui/Sources/TagField`) on the DOM: the committed tags as Bloom's Chips and the caret after them, in Bloom's
//! InputGroup (a text field's own shell), the keys the caret answers first through `.onKeyCommand`, the suggestions in flow under
//! it as Bloom's ListItems; no B0960, and nothing out of flow.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MODULE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources/TagField");

/// The TagField module as BloomUI declares it, copied into a package of its own (one for each file: the tests run side by side).
fn package(file: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-tag-field").join(file);
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/TagField");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"TagField\"),\n  ]\n)\n",
    )
    .unwrap();
    for file in std::fs::read_dir(MODULE).unwrap() {
        let file = file.unwrap().path();
        std::fs::copy(&file, module.join(file.file_name().unwrap())).unwrap();
    }
    root
}

fn compiled(file: &str) -> bloom_lang::Output {
    let path = package(file).join("Sources/TagField").join(file);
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
fn the_tag_field_is_chips_and_a_caret_in_an_input_group() {
    let out = compiled("TagField.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for part in [
        "export function TagField(",
        "InputGroup(",
        "m$wrap(",
        "Chip(",
        "m$onClose(",
        "m$onKeyCommand(",
        "m$focused(",
        "ListItem(",
    ] {
        assert!(out.code.contains(part), "{part}: {}", out.code);
    }
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
        assert!(!out.code.contains(out_of_flow), "{out_of_flow}: {}", out.code);
    }
}

#[test]
fn the_tag_rules_are_plain_functions() {
    let out = compiled("TagRules.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for part in
        ["export function commitTag(", "export function typeTags(", "export function filterTagSuggestions("]
    {
        assert!(out.code.contains(part), "{part}: {}", out.code);
    }
}
