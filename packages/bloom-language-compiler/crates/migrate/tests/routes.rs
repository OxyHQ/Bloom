//! Route files (`app/…`): what a route component's TS drew, and the params it guards.

use bloom_migrate::{Status, migrate};

fn route(name: &str, ts: &str) -> String {
    let options = bloom_lang::Options { allow_ts_imports: true, ..Default::default() };
    let m = migrate(ts, &format!("app/{name}.tsx"), &options);
    assert!(matches!(m.status, Status::Migrated | Status::NeedsReview), "{:?} {:?}", m.reasons, m.bloom);
    m.bloom.unwrap_or_default()
}

/// A route that draws Bloom's `Screen` itself keeps the screen host's chrome.
#[test]
fn a_route_that_draws_its_screen_is_left_alone() {
    let bloom = route(
        "settings",
        "import { Text, toElement } from '@oxy.so/bloom-language';\n\
         import { screen } from '@oxy.so/bloom-language/router';\n\n\
         export default screen(function Settings() {\n  return Text('Settings');\n});\n",
    );
    assert!(!bloom.contains(".ownScreen()"), "{bloom}");
}
