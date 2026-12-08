//! Bloom's share on Kotlin (`shareUrl` and `useShare` of src/hooks/share.ts): native Share did
//! nothing, as the Kotlin runtime had no way to send a link (native-screens-profile-13, Mention's
//! profile Share on the Pixel 8a). It sends one as React Native's `Share.share` does on Android.

use std::path::Path;

fn read(path: &str) -> String {
    std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join(path)).unwrap()
}

#[test]
fn the_runtime_ships_share() {
    assert!(
        read("src/android.rs").contains(
            r#"("so/oxy/bloom/ui/Share.kt", include_str!("../../../../runtime/android/so/oxy/bloom/ui/Share.kt"))"#
        ),
        "a project bloom-native writes carries Share.kt"
    );
}

#[test]
fn a_link_goes_to_the_system_chooser_as_react_native_sends_it() {
    let share = read("../../../runtime/android/so/oxy/bloom/ui/Share.kt");
    for needed in [
        "Intent(Intent.ACTION_SEND)",
        r#"type = "text/plain""#,
        "putExtra(Intent.EXTRA_TEXT, shareText(input))",
        // React Native's `title` is the subject, and its chooser has no title of its own.
        "putExtra(Intent.EXTRA_SUBJECT, it)",
        "Intent.createChooser(send, null)",
        // An application context starts the chooser in a task of its own, as React Native does
        // without a current activity.
        "if (context !is Activity) chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)",
    ] {
        assert!(share.contains(needed), "Share.kt lacks `{needed}`");
    }
    // Android's sheet takes only text: the link rides after the message, on its own line, and an
    // empty message is none (share.ts's `message ? … : url`).
    assert!(
        share.contains(
            r#"input.message?.takeIf { it.isNotEmpty() }?.let { "$it\n${input.url}" } ?: input.url"#
        )
    );
}

#[test]
fn with_no_chooser_the_link_is_copied_and_nothing_throws() {
    let share = read("../../../runtime/android/so/oxy/bloom/ui/Share.kt");
    assert!(share.contains("runCatching { context.startActivity(chooser) }"));
    assert!(share.contains("onFailure = { copy(context, input.copyText) }"));
    assert!(share.contains("ClipData.newPlainText(null, text)"));
    assert!(share.contains("onSuccess = { ShareOutcome.Copied }, onFailure = { ShareOutcome.Failed }"));
    // The outcomes are Bloom's `ShareOutcome` strings.
    for (case, value) in
        [("Shared", "shared"), ("Copied", "copied"), ("Dismissed", "dismissed"), ("Failed", "failed")]
    {
        assert!(share.contains(&format!(r#"{case}("{value}"),"#)), "no `{case}`");
    }
}

#[test]
fn use_share_shares_from_its_activity_and_keeps_the_outcome() {
    let share = read("../../../runtime/android/so/oxy/bloom/ui/Share.kt");
    assert!(share.contains("fun useShare(): BloomShare"));
    assert!(share.contains("androidx.compose.ui.platform.LocalContext.current"));
    assert!(share.contains(
        "fun shareUrl(input: ShareUrlInput): ShareOutcome = shareUrl(input, context).also { last.value = it }"
    ));
    assert!(share.contains("val copied: Boolean get() = last.value == ShareOutcome.Copied"));
}
