//! Route files (`app/…`): what a route component's TS drew, and the params it guards.

use bloom_migrate::{Status, migrate};

fn route(name: &str, ts: &str) -> String {
    let options = bloom_lang::Options { allow_ts_imports: true, ..Default::default() };
    let m = migrate(ts, &format!("app/{name}.tsx"), &options);
    assert!(matches!(m.status, Status::Migrated | Status::NeedsReview), "{:?} {:?}", m.reasons, m.bloom);
    m.bloom.unwrap_or_default()
}

/// A plain route component that draws no Screen of Bloom's: its root is a surface of its own,
/// so the screen host adds no chrome (a header, its inset) the TS never drew.
#[test]
fn a_plain_route_owns_its_screen() {
    let bloom = route(
        "redirect",
        "import { VStack, Text, toElement } from '@oxy.so/bloom-language';\n\n\
         export default function Redirect() {\n  return toElement(VStack(Text('Moved')));\n}\n",
    );
    assert!(bloom.contains(".ownScreen()"), "{bloom}");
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

/// A route that draws Bloom's TS `<Screen>` element (`@oxy.so/bloom/screen`): that component draws
/// the screen, so the route is a surface of its own and the language's host adds no second Screen.
#[test]
fn a_route_drawing_the_ts_screen_element_owns_its_screen() {
    let bloom = route(
        "lanes",
        "import { Screen } from '@oxy.so/bloom/screen';\n\
         import { Header, Text, VStack, toElement } from '@oxy.so/bloom-language';\n\n\
         export default function ProbeScreen() {\n  const header = toElement(Header('Probe').inPage());\n  \
         return <Screen header={header}>{toElement(VStack(Text('body')))}</Screen>;\n}\n",
    );
    assert!(bloom.contains(".ownScreen()"), "{bloom}");
}

/// `useLocalSearchParams<{ id: string }>()` whose TS tests `id` (`if (id)`): the type argument is
/// not checked against the URL, and the guard says the param can be absent, so it is optional.
#[test]
fn a_guarded_route_param_is_optional() {
    let bloom = route(
        "item",
        "import { Text, toElement } from '@oxy.so/bloom-language';\n\
         import { useLocalSearchParams } from 'expo-router';\n\n\
         export default function Item() {\n  const { id, tab } = useLocalSearchParams<{ id: string; tab: string }>();\n  \
         return toElement(Text(id ? `Item ${id} ${tab}` : 'None'));\n}\n",
    );
    // The route's own lets, which the language reads from the URL (Bloom #1431).
    assert!(bloom.contains("  let id: String?\n  let tab: String\n"), "{bloom}");
    assert!(!bloom.contains("useLocalSearchParams"), "{bloom}");
}
