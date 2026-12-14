use std::path::Path;
use std::process::Command;

#[test]
fn a_compiled_library_preserves_the_composers_options() {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../test/packages/message-composer");
    let target = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("composer-library");
    // The CLI writes its standard-library cache beside the source package.
    let package = target.join("source");
    std::fs::create_dir_all(package.join("Sources/Screen")).unwrap();
    for rel in ["Package.bloom", "Sources/Screen/Screen.bloom"] {
        std::fs::copy(fixture.join(rel), package.join(rel)).unwrap();
    }
    let compile = |renderer: &str| {
        Command::new(env!("CARGO_BIN_EXE_bloomc"))
            .arg("build")
            .arg(&package)
            .args(["--lib", "--emit", "ts", "--platform", "web", "--out"])
            .arg(target.join(renderer))
            .output()
            .unwrap()
    };
    let dom = compile("dom");
    assert!(dom.status.success(), "{}", String::from_utf8_lossy(&dom.stderr));
    let js = std::fs::read_to_string(target.join("dom/Sources/Screen/Screen.ts")).unwrap();
    assert!(js.contains("@oxy.so/bloom-language/dom") && !js.contains("from \"react\""));
    for text in [
        "m$expandOnFocus",
        "m$maxLines",
        "m$onSubmit",
        "m$layout",
        "m$autoGrow",
        "Composer([draft, setDraft]",
    ] {
        assert!(js.contains(text), "{text} missing from {js}");
    }

    // A host-specific attachment menu cannot disappear silently in a standalone build.
    let file = package.join("Sources/Screen/Screen.bloom");
    std::fs::write(
        &file,
        std::fs::read_to_string(&file)
            .unwrap()
            .replace("let maxLines: Int", "let models: [String]\n  let maxLines: Int")
            .replace("MessageOptions(layout:", "MessageOptions(models: [\"Deep\"], layout:"),
    )
    .unwrap();
    let unsupported = compile("dom");
    assert!(!unsupported.status.success());
    let message = format!(
        "{}{}",
        String::from_utf8_lossy(&unsupported.stdout),
        String::from_utf8_lossy(&unsupported.stderr)
    );
    assert!(message.contains("standalone Composer option `models`"), "{message}");
}
