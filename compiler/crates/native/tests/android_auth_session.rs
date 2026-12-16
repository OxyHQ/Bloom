//! `Browser.openAuthSession` on Android (`runtime/android/so/oxy/bloom/ui/Links.kt`'s `BloomAuthSession`): the provider's return is a
//! deep link that the waiting session takes before any route is looked up, so the screen that asked gets it and no screen is pushed
//! (Gemies' reconnect from Settings came back to the connectors store). The Custom Tab opens from the app's activity, so the return,
//! brought to the `singleTask` activity, clears it.

use std::path::Path;

fn runtime(file: &str) -> String {
    std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom").join(file),
    )
    .unwrap_or_else(|e| panic!("{file}: {e}"))
}

#[test]
fn a_deep_link_is_the_waiting_sessions_before_it_is_a_route() {
    let navigation = runtime("ui/Navigation.kt");
    let open = navigation.find("fun open(uri: android.net.Uri): Boolean {").expect("Navigation.open(uri)");
    let body = &navigation[open..];
    let take = body.find("BloomAuthSession.take(uri)").expect("the session is asked");
    let route = body.find("segments(uri)").expect("the route is read");
    assert!(take < route, "the session takes its return before a route opens");
}

#[test]
fn the_tab_opens_from_the_apps_activity_and_ends_when_the_person_comes_back() {
    let links = runtime("ui/Links.kt");
    assert!(links.contains("BloomLinks.openInBrowser(BloomLinks.hostContext, page, BloomLinks.hostToolbar)"));
    // The root's activity is the host while it is drawn.
    assert!(
        links.contains("BloomLinks.attach(context)")
            && links.contains("onDispose { BloomLinks.detach(context) }")
    );
    // Back in front with no return: none, after the grace a late hand-over gets.
    assert!(links.contains("override fun onActivityResumed(activity: Activity)"));
    assert!(links.contains("main.postDelayed({ if (waiting === now) finish(now, null) }, RETURN_GRACE_MS)"));
    let externs = runtime("std/BrowserExterns.kt");
    assert!(externs.contains(
        "internal suspend fun authSessionOpen(url: String, returnTo: String, signal: TaskSignal?): String?"
    ));
}
