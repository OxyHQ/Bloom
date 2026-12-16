//! `.toastHost()` on the native backends: the view hosts the toasts raised while it is in front. Kotlin draws it in the runtime's
//! `BloomToastHost` (`Toast.kt`), around the view and its screen chrome, whose bottom toolbar claims its room to it so the stack stands
//! above the composer; SwiftUI applies BloomUI's `bloomHostsToasts()` (`Toast.swift`), whose screen bottom toolbar draws the stack above
//! itself. The app root's own stack is unchanged (`BloomToastStack`, `bloomToastHost()`).

use std::path::PathBuf;

/// A thread: its lines, a reply's vote that raises a toast, and its composer as the screen's own bottom toolbar (Gemies' shape: a view
/// value with its bar).
const THREAD: &str = "public struct Thread: View {\n  @State private var draft = \"\"\n  var body: some View {\n    \
    lines()\n      \
    .bottomToolbar(HStack { Text(\"Composer\") }, { placement: \"overlay\", keyboard: \"follow\", tabs: true })\n      \
    .toastHost()\n  }\n\n  \
    func lines() -> some View {\n    \
    ScrollView {\n      VStack { Button(\"Like\") { toast.success(\"Thanks for your feedback!\") } }\n    }\n  }\n}\n\n\
    public struct Sheet: View {\n  var body: some View {\n    \
    VStack { Button(\"Copy\") { toast(\"Copied\") } }\n      .toastHost()\n  }\n}\n";

fn package(tag: &str, platform: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
        .join(format!("toast-host-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Chat");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!("let package = Package(\n  name: \"Chat\",\n  platforms: [{platform}],\n  targets: [.module(\"Chat\")]\n)\n"),
    )
    .expect("manifest");
    std::fs::write(module.join("Chat.bloom"), THREAD).expect("source");
    root
}

fn kotlin() -> String {
    let root = package("kotlin", ".android(26)");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.as_str()).collect()
}

fn swift() -> String {
    let root = package("swift", ".iOS(17)");
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.into_iter().map(|f| f.text).collect()
}

fn runtime(file: &str) -> String {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime").join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

#[test]
fn kotlin_hosts_around_the_screen_chrome_whose_bar_claims_its_room() {
    let text = kotlin();
    // The thread: the host around its chrome, so the chrome's bottom toolbar (the composer) claims its room to it.
    let host = text.find("BloomToastHost {").unwrap_or_else(|| panic!("no host in\n{text}"));
    let chrome = text[host..].find("ScreenChrome(").map(|at| host + at).expect("the thread's chrome");
    assert!(text[host..chrome].lines().count() <= 2, "the chrome is the host's content:\n{text}");
    // The sheet: a host around a view with no chrome, which draws the stack at its foot; it adds no chrome or scroll of its own.
    assert_eq!(text.matches("BloomToastHost {").count(), 2, "{text}");
    let toast = runtime("android/so/oxy/bloom/ui/Toast.kt");
    assert!(
        toast.contains("fun BloomToastHost(modifier: Modifier = Modifier, content: @Composable () -> Unit)")
    );
    assert!(
        toast.contains("if (BloomToasts.hosts.isNotEmpty()) return"),
        "the root draws nothing while a host does"
    );
    let chrome = runtime("android/so/oxy/bloom/ui/Chrome.kt");
    assert!(
        chrome.contains("ClaimToastHostRoom { if (showsBottomToolbar) bottomToolbarRoom.intValue else 0 }")
    );
}

#[test]
fn swiftui_hosts_with_bloomui_and_the_screen_bar_draws_above_itself() {
    let text = swift();
    assert_eq!(text.matches(".bloomHostsToasts()").count(), 2, "{text}");
    assert!(!text.contains(".bloomToastHost()"), "the root's stack is the app entry's alone:\n{text}");
    let toast = runtime("ios/Sources/BloomUI/Nodes/Toast.swift");
    assert!(toast.contains("public func bloomHostsToasts() -> some View"));
    let bar = runtime("ios/Sources/BloomUI/Nodes/ScreenBottomToolbar.swift");
    assert!(bar.contains("BloomToastsAboveBar(host: toastHost)"));
}
