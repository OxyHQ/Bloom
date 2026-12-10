//! A module that imports a `.bloom` module (a route drawing its screen as JSX) is migrated as an
//! embedded-language module, with no `@oxy.so/bloom-language` import of its own.

use bloom_migrate::{Status, is_language_module, migrate};

#[test]
fn a_bloom_importer_is_a_language_module() {
    let route = "import { WelcomeScreen } from '@/components/WelcomeScreen.bloom';\n\n\
                 export default function Welcome() {\n  return <WelcomeScreen />;\n}\n";
    assert!(is_language_module(route));
    let multiline = "import {\n  WelcomeScreen,\n} from \"./WelcomeScreen.bloom\";\n";
    assert!(is_language_module(multiline));
    // A TS module of neither kind is skipped, as before.
    let plain =
        "import { View } from 'react-native';\n\nexport default function A() {\n  return <View />;\n}\n";
    assert!(!is_language_module(plain));
    let options = bloom_lang::Options { allow_ts_imports: true, ..Default::default() };
    assert_eq!(migrate(plain, "app/a.tsx", &options).status, Status::Skipped);
    // A string that only mentions `.bloom` is not an import.
    assert!(!is_language_module("const name = 'x.bloom';\n"));
}

#[test]
fn a_route_drawing_a_bloom_screen_is_migrated() {
    let root = std::env::temp_dir().join(format!("bloom-migrate-importers-{}", std::process::id()));
    std::fs::create_dir_all(root.join("app")).expect("a temporary app");
    std::fs::create_dir_all(root.join("components")).expect("a component folder");
    std::fs::write(
        root.join("components/WelcomeScreen.bloom"),
        "public struct WelcomeScreen: Screen {\n  let title: String\n  var body: some View { Text(title) }\n}\n",
    )
    .expect("a screen");
    let route = "import { WelcomeScreen } from '../components/WelcomeScreen.bloom';\n\n\
                 export default function Welcome() {\n  return <WelcomeScreen title=\"Hi\" />;\n}\n";
    let options =
        bloom_lang::Options { root: Some(root.clone()), allow_ts_imports: true, ..Default::default() };
    let m = migrate(route, "app/welcome.tsx", &options);
    let _ = std::fs::remove_dir_all(&root);
    assert_ne!(m.status, Status::Skipped);
    // B0603 here is the checker's (#1466); this only asks that the route is taken up.
    let bloom = m.bloom.unwrap_or_default();
    assert!(bloom.contains("WelcomeScreen(title: \"Hi\")"), "{bloom}\n{:?}", m.reasons);
}
