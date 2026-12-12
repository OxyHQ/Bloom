//! `NavigationStack(destinations:)`: the app's other places, which the stack keeps as it keeps its root and its tabs.
mod scratch;

#[test]
fn a_stack_takes_the_places_its_sidebar_opens() {
    let root = scratch::fixture("stack-destinations");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(text.contains("destinations = listOf(Route.Explore)"), "{text}");
}
