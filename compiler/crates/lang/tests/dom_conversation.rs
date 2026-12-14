//! BloomUI's `Conversation` (`ui/Sources/Conversation`, docs/conversation.mdx): the thread's list draws on the DOM, behind its lines the
//! theme's own background unless the app asks for the animated colour field (`ambient: true`, Gemies' chats; Allo's and Mention's
//! conversations keep the plain background).

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const LINES: &str = include_str!("../../../../ui/Sources/Conversation/ConversationLines.bloom");

fn package(name: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-conversation").join(name);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/Conversation")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(name: \"Bench\", platforms: [.web], targets: [.module(\"Conversation\")])\n",
    )
    .unwrap();
    let module = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../ui/Sources/Conversation");
    for entry in std::fs::read_dir(&module).unwrap().flatten() {
        let file = entry.path();
        if file.extension().is_some_and(|e| e == "bloom") {
            std::fs::copy(&file, root.join("Sources/Conversation").join(file.file_name().unwrap())).unwrap();
        }
    }
    root
}

#[test]
fn the_conversations_animated_background_is_the_apps_choice() {
    let root = package("lines");
    let path = root.join("Sources/Conversation/ConversationLines.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || compile(LINES, &path.to_string_lossy(), &options))
        .unwrap()
        .join()
        .unwrap();
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    // The list's underlay is the conversation's background, never the field itself.
    assert!(out.code.contains("ConversationBackground("), "{}", out.code);
    assert_eq!(out.code.matches("AmbientField(").count(), 1, "{}", out.code);
    // The field is drawn only where `ambient` asks for it, and `ambient` is off unless the app says so.
    let background =
        &out.code[out.code.find("function ConversationBackground").expect("ConversationBackground")..];
    assert!(background.contains("ambient"), "{background}");
    assert!(LINES.contains("var ambient: Bool = false"), "the animated background is on by default again");
}

/// The name in a conversation's toolbar is Bloom's Button, glass as the toolbar's Back is, never a capsule of the toolbar's own: the same
/// control, size, height and corner as Back, and a press opens who the conversation is with.
#[test]
fn the_conversations_name_is_the_toolbars_glass_button() {
    let source = include_str!("../../../../ui/Sources/Conversation/ConversationToolbar.bloom");
    let root = package("toolbar");
    let path = root.join("Sources/Conversation/ConversationToolbar.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || compile(source, &path.to_string_lossy(), &options))
        .unwrap()
        .join()
        .unwrap();
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(!source.contains("titleAppearance"), "the name is a capsule of the toolbar's own again");
    let identity = &out.code[out.code.find("function ConversationIdentity").expect("ConversationIdentity")..];
    assert!(identity.contains("Button("), "{identity}");
    assert!(identity.contains("\"glass\""), "{identity}");
    assert!(identity.contains("m$onPress("), "{identity}");
}
