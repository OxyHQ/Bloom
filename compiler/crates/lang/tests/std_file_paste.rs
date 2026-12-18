//! The standard library's `FileDrop(onDrop:onPaste:onTargetChange:)`: the files pasted into a composer handed over as a drop's are
//! (`PickedDocument`s), `onPaste` given or left out, and whether files are dragged over it, on the DOM; its surfaces are `file-drop.ts`'s
//! `filePasteSurface` and `fileTargetSurface` (`compiler/test/stdlib-file-drop.test.ts`).

use bloom_lang::{Options, compile};
use std::path::PathBuf;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("std-file-paste").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  platforms: [.android(26), .web],
  targets: [
    .module("Chat"),
  ]
)
"#;

const COMPOSER: &str = r#"public struct Attachments: View {
  @State var names: [String] = []
  @State var dropping = false

  public var body: some View {
    VStack {
      FileDrop(onDrop: { files in names = files.map { $0.name } }, onPaste: { files in names = files.map { $0.name } }) {
        Text("composer")
      }
      FileDrop(onDrop: { files in names = files.map { $0.name } }) { Text("drop only") }
      FileDrop(onDrop: { files in names = files.map { $0.name } }, onTargetChange: { over in dropping = over }) {
        Text(dropping ? "drop here" : "composer")
      }
    }
  }
}
"#;

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

fn on_a_big_stack<T: Send + 'static>(run: impl FnOnce() -> T + Send + 'static) -> T {
    std::thread::Builder::new().stack_size(16 * 1024 * 1024).spawn(run).unwrap().join().unwrap()
}

#[test]
fn a_file_drop_takes_a_paste_when_it_is_given_one() {
    let root = package("app", &[("Package.bloom", MANIFEST), ("Sources/Chat/Attachments.bloom", COMPOSER)]);
    bloom_lang::stdlib::ensure(&root);
    let path = root.join("Sources/Chat/Attachments.bloom");
    let out = on_a_big_stack(move || compile(COMPOSER, &path.to_string_lossy(), &Options::default()));
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("FileDrop("), "{}", out.code);

    // The standard library's own FileDrop, compiled as an app's build compiles it: the paste's surface when `onPaste` is given.
    let std = root.join(".bloom/std/Bloom");
    let source = std::fs::read_to_string(std.join("FileDrop.bloom")).unwrap();
    let file = std.join("FileDrop.bloom");
    let out = on_a_big_stack(move || compile(&source, &file.to_string_lossy(), &Options::default()));
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("filePasteSurface"), "{}", out.code);
    assert!(out.code.contains("fileDropSurface"), "{}", out.code);
    // The drag-over state's surface when `onTargetChange` is given.
    assert!(out.code.contains("fileTargetSurface"), "{}", out.code);
    let sidecar = std::fs::read_to_string(std.join("file-drop.ts")).unwrap();
    assert!(sidecar.contains("export function filePasteSurface("), "{sidecar}");
    assert!(sidecar.contains("export function fileTargetSurface("), "{sidecar}");
}
