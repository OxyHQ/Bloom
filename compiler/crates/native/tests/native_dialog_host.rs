//! The host's dialogs on Kotlin (`DialogHost`, over `DialogQueue`): an app that compiles the
//! standard library's `Dialogs` ships them and has them at its root; one that doesn't, neither.
//! Their behaviour (the answers, the stack, a cancelled caller) is `tests/jvm/DialogsConformance.kt`.

use std::path::{Path, PathBuf};

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-dialog-host-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Posts\",\n  platforms: [.android(26)],\n  targets: [.module(\"Posts\")]\n)\n",
        ),
        ("Sources/Posts/Posts.bloom", source),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    root
}

/// The project's activity and the runtime's paths, for `root` compiled with `std`.
fn project(root: &Path, std: &[&str]) -> (String, Vec<String>) {
    let program = bloom_native::load_with_std(root, std)
        .unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let dir = root.join("project");
    bloom_native::android::write_project(&dir, &program, "so.bloom.posts").expect("project");
    let activity = std::fs::read_to_string(dir.join("app/src/main/kotlin/so/bloom/posts/MainActivity.kt"))
        .unwrap_or_default();
    let paths = bloom_native::android::runtime_sources(&program)
        .into_iter()
        .map(|f| f.path.to_string_lossy().into_owned())
        .collect();
    let _ = std::fs::remove_dir_all(root);
    (activity, paths)
}

#[test]
fn an_app_that_asks_has_the_hosts_dialogs_at_its_root() {
    let root = package(
        "asks",
        "public func deletePost() async -> Bool {\n  await confirm(title: \"Delete post?\", destructive: true)\n}\n\npublic struct App: View {\n  var body: some View {\n    Text(\"Hi\")\n  }\n}\n",
    );
    let (activity, paths) = project(&root, &["Core", "Dialogs"]);
    assert!(
        activity.contains(
            "ConnectionFrame(R.raw.bloom_connection_messages) { App(); so.oxy.bloom.ui.DialogHost(); so.oxy.bloom.ui.BloomToastStack() }"
        ),
        "{activity}"
    );
    for file in [
        "so/oxy/bloom/std/DialogsExterns.kt",
        "so/oxy/bloom/std/DialogQueue.kt",
        "so/oxy/bloom/ui/DialogHost.kt",
    ] {
        assert!(paths.iter().any(|p| p == file), "{file} not in {paths:?}");
    }
}

#[test]
fn an_app_that_never_asks_ships_no_dialogs() {
    let root =
        package("never", "public struct App: View {\n  var body: some View {\n    Text(\"Hi\")\n  }\n}\n");
    let (activity, paths) = project(&root, &["Core"]);
    assert!(
        activity.contains(
            "ConnectionFrame(R.raw.bloom_connection_messages) { App(); so.oxy.bloom.ui.BloomToastStack() }"
        ),
        "{activity}"
    );
    assert!(!paths.iter().any(|p| p.contains("Dialog")), "{paths:?}");
}

#[test]
fn the_host_installs_its_queue_draws_the_newest_and_answers_false_when_it_leaves() {
    let host = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/DialogHost.kt"),
    )
    .expect("DialogHost.kt");
    assert!(host.contains("bloomDialogs = queue"));
    assert!(host.contains("if (bloomDialogs === queue) bloomDialogs = null\n      queue.dismissAll()"));
    assert!(host.contains("val top = pending.lastOrNull() ?: return"));
    // Back and the backdrop answer false; the destructive confirm is the danger tone.
    assert!(host.contains("onDismissRequest = { onAnswer(false) }"));
    assert!(host.contains("tint = if (request.destructive) Tone.danger else Tone.accent"));
}
