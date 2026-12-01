//! `navigate(path, label: v)`: a label that is not one of the route's `[param]`s is the URL's
//! query (`/search?q=…`); one edit from a `[param]` the call leaves out, it is B0702.

use bloom_lang::{Options, compile};

/// An app tree with `/search` and `/posts/[id]`, removed when dropped.
struct App(std::path::PathBuf);

impl App {
    fn new(name: &str) -> App {
        let root = std::env::temp_dir().join(format!("bloom-navq-{}-{name}", std::process::id()));
        let app = root.join("app");
        std::fs::create_dir_all(app.join("posts")).expect("a temporary app");
        let page = "export default function Page() { return null; }\n";
        std::fs::write(app.join("search.tsx"), page).expect("a route");
        std::fs::write(app.join("posts/[id].tsx"), page).expect("a route");
        App(root)
    }

    fn codes(&self, call: &str) -> Vec<(String, String)> {
        let source = format!(
            "view Link(postId: Int, text: String, flags: [String]) {{\n  body {{ Button(Text(\"Go\")).onPress({call}) }}\n}}\n"
        );
        let options = Options { root: Some(self.0.clone()), ..Default::default() };
        compile(&source, "Link.bloom", &options)
            .diagnostics
            .into_iter()
            .filter(|d| d.code.starts_with("B07"))
            .map(|d| (d.code.to_string(), d.message.clone()))
            .collect()
    }
}

impl Drop for App {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn a_label_that_is_not_a_segment_is_the_query() {
    let app = App::new("query");
    assert_eq!(app.codes("navigate(\"/search\", q: text)"), vec![]);
    assert_eq!(app.codes("navigate(\"/search\", q: text, page: 2)"), vec![]);
    assert_eq!(app.codes("navigate(\"/posts/[id]\", id: postId, slug: text)"), vec![]);
    // A route written out (`/posts/7`) has no `[param]`: every label is its query.
    assert_eq!(app.codes("navigate(\"/posts/7\", tab: \"replies\")"), vec![]);
}

#[test]
fn a_query_value_is_a_string_or_a_number() {
    let app = App::new("value");
    let got = app.codes("navigate(\"/search\", tags: flags)");
    assert_eq!(got.len(), 1, "{got:?}");
    assert_eq!(got[0].0, "B0702");
    assert!(got[0].1.starts_with("a query parameter is a string or a number"), "{got:?}");
}

#[test]
fn a_label_one_edit_from_a_missing_param_is_a_misspelling() {
    let app = App::new("near");
    let got = app.codes("navigate(\"/posts/[id]\", ids: postId)");
    // Reported once, as the misspelling, not also as `id` not given.
    assert_eq!(got, vec![("B0702".to_string(), "`/posts/[id]` has no parameter `ids`".to_string())]);
    // With `[id]` given, a near label is a query parameter of its own.
    assert_eq!(app.codes("navigate(\"/posts/[id]\", id: postId, ids: text)"), vec![]);
    // A missing `[param]` with no near label is still B0702.
    let missing = app.codes("navigate(\"/posts/[id]\", page: 2)");
    assert_eq!(missing, vec![("B0702".to_string(), "`/posts/[id]` needs `id`".to_string())]);
}
