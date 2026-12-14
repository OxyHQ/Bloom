//! BloomUI's `FileUpload` (`ui/Sources/FileUpload`) on the DOM: the drop zone in Bloom's `FileDrop`, a press opening Bloom's
//! `DocumentPicker`, its dashed outline through `.borderStyle`, the upload's progress round its outline (`ProgressOutline` over the busy
//! box); no B0960, and nothing out of flow.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MODULE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources/FileUpload");

/// The FileUpload module as BloomUI declares it, copied into a package of its own (one for each file: the tests run side by side).
fn package(file: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-file-upload").join(file);
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/FileUpload");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"FileUpload\"),\n  ]\n)\n",
    )
    .unwrap();
    for file in std::fs::read_dir(MODULE).unwrap() {
        let file = file.unwrap().path();
        std::fs::copy(&file, module.join(file.file_name().unwrap())).unwrap();
    }
    root
}

fn compiled(file: &str) -> bloom_lang::Output {
    let path = package(file).join("Sources/FileUpload").join(file);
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
fn the_file_upload_is_a_file_drop_around_its_box() {
    let out = compiled("FileUpload.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for part in [
        "export function FileUpload(",
        "FileDrop(",
        "DocumentPicker",
        "m$borderStyle(",
        "m$onPress(",
        "ProgressOutline(",
        "m$overlay(",
    ] {
        assert!(out.code.contains(part), "{part}: {}", out.code);
    }
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
        assert!(!out.code.contains(out_of_flow), "{out_of_flow}: {}", out.code);
    }
}

#[test]
fn the_file_rules_are_plain_functions() {
    let out = compiled("FileRules.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for part in [
        "export function fileRejection(",
        "export function formatFileSize(",
        "export function fileUploadPhase(",
    ] {
        assert!(out.code.contains(part), "{part}: {}", out.code);
    }
}
