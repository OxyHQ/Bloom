//! `.onScreenFocus { }` / `.onScreenBlur { }` at the end of a view's body: the screen's focus
//! effect, the language router's `useScreenFocus` (expo-router's `useFocusEffect`).

use bloom_lang::{Options, compile};

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

const FEED: &str = "public struct FeedScreen: View {
  @State var visible = false
  var body: some View {
    Text(visible ? \"on\" : \"off\")
      .onScreenFocus {
        visible = true
      }
      .onScreenBlur {
        visible = false
      }
  }
}
";

#[test]
fn focus_and_blur_are_the_routers_focus_effect() {
    let out = compile(FEED, "FeedScreen.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(
        out.code.contains("import { useScreenFocus } from \"@oxy.so/bloom-language/router\";"),
        "{}",
        out.code
    );
    assert_eq!(out.code.matches("useScreenFocus(() => {").count(), 2, "{}", out.code);
    // The blur is the focus effect's cleanup.
    assert!(out.code.contains("return () => "), "{}", out.code);
    // No dependency list: the latest body runs at each focus.
    assert!(!out.code.contains("useEffect("), "{}", out.code);
    assert!(!out.code.contains("}, []);"), "{}", out.code);
}

#[test]
fn appear_effects_stay_reacts_effects_beside_focus() {
    let source = "public struct S: View {
  @State var n = 0
  var body: some View {
    Text(\"\\(n)\")
      .onAppear {
        n = 1
      }
      .onScreenFocus {
        n = 2
      }
  }
}
";
    let out = compile(source, "S.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("useEffect(() => {"), "{}", out.code);
    assert!(out.code.contains("useScreenFocus(() => {"), "{}", out.code);
}
