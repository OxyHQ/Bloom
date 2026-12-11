//! The Android runtime's text input interceptors stay the same object across recompositions.

/// Compose restarts a field's input session whenever its `InterceptPlatformTextInput` interceptor changes
/// (`snapshotFlow { interceptor }.collectLatest`), and the restarted session shows the keyboard. A lambda written at the call is a new
/// interceptor at each recomposition: on Mention's Search the keyboard the person put away came back up as the keyboard left, as results
/// arrived and as the page scrolled (a search field asks for no suggestions, so it is always intercepted). Every interceptor is one object.
#[test]
fn an_interceptor_is_one_object_never_a_lambda_per_composition() {
    let runtime = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android");
    let mut sources = vec![];
    walk(&runtime, &mut sources);
    let mut calls = 0;
    for (path, text) in &sources {
        for (at, _) in text.match_indices("InterceptPlatformTextInput(") {
            if text[..at].ends_with("import androidx.compose.ui.platform.") {
                continue;
            }
            calls += 1;
            let call = &text[at..text[at..].find('\n').map_or(text.len(), |end| at + end)];
            assert!(
                !call.contains("interceptor = {") && !call.ends_with("InterceptPlatformTextInput("),
                "{}: an interceptor written at the call restarts the keyboard at each recomposition: {call}",
                path.display()
            );
        }
    }
    assert!(calls > 0, "the runtime intercepts text input (NoSuggestions)");
    let inputs = std::fs::read_to_string(runtime.join("so/oxy/bloom/ui/Inputs.kt")).expect("Inputs.kt");
    assert!(
        inputs.contains("private val NoSuggestionsInterceptor = PlatformTextInputInterceptor {"),
        "Inputs.kt"
    );
}

fn walk(dir: &std::path::Path, out: &mut Vec<(std::path::PathBuf, String)>) {
    for entry in std::fs::read_dir(dir).expect("runtime").flatten() {
        let path = entry.path();
        if path.is_dir() {
            walk(&path, out);
        } else if path.extension().is_some_and(|e| e == "kt") {
            out.push((path.clone(), std::fs::read_to_string(&path).expect("a runtime file")));
        }
    }
}
