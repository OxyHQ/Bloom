//! `@route("/@:handle")` above a case of a `Routable` enum: the path the case is served at. The checker holds it to the case's values.

use bloom_lang::{Options, compile};

fn codes(source: &str) -> Vec<(String, String)> {
    compile(source, "Routes.bloom", &Options::default())
        .diagnostics
        .into_iter()
        .filter(|d| d.code == "B0106")
        .map(|d| (d.code.to_string(), d.message.clone()))
        .collect()
}

fn enum_with(case: &str) -> String {
    format!("public enum Route: Routable {{\n  case home\n  {case}\n}}\n")
}

#[test]
fn a_route_that_names_the_cases_values_is_accepted() {
    for case in [
        "@route(\"/@:handle\")\n  case gemie(handle: String)",
        "@route(\"/@:handle/details\")\n  case details(handle: String)",
        "@route(\"/agents/:id\")\n  case agent(id: Int)",
        "@route(\"/agents/new\")\n  case agentNew",
        "@route(\"/search/:query\")\n  case search(query: String?)",
        "@route(\"/search\")\n  case search(query: String?)",
        "@route(\"/:slug\")\n  case anything(slug: String)",
        // A label the path does not name is the address's query: required, or Optional and left off.
        "@route(\"/feeds/view\")\n  case feedView(descriptor: String)",
        "@route(\"/agents/:id\")\n  case agentTab(id: Int, tab: String?)",
        "@route(\"/search\")\n  case find(query: String, page: Int, exact: Bool)",
        // A catch-all: the rest of the path.
        "@route(\"/docs/*rest\")\n  case docs(rest: [String])",
        "@route(\"/*path\")\n  case notFound(path: [String])",
        // A query value named in the address: any name, a keyword of the language or no identifier included.
        "@route(\"/login?screen=:startsAt&redirect-uri=:redirect\")\n  case login(error: String?, startsAt: String?, redirect: String?)",
    ] {
        assert_eq!(codes(&enum_with(case)), vec![], "{case}");
    }
}

#[test]
fn a_route_that_does_not_fit_its_case_says_why() {
    let cases = [
        ("@route(\"/@:name\")\n  case gemie(handle: String)", "is no associated value"),
        ("@route(\"/a/:id/:id\")\n  case x(id: String)", "twice"),
        ("@route(\"@:handle\")\n  case gemie(handle: String)", "starts with `/`"),
        ("@route(\"/a//b\")\n  case x", "empty segment"),
        ("@route(\"/@:\")\n  case x", "parameter is `:name`"),
        ("@route(\"/a\")\n  case x(String)", "need labels"),
        ("@route(\"/a/:n\")\n  case x(n: [String])", "no value a path segment holds"),
        // A query value is held to the same types as a path's.
        ("@route(\"/a\")\n  case x(n: [String], m: String)", "no value a path segment holds"),
        ("@route(\"/docs/*rest\")\n  case docs(rest: String)", "is a catch-all, so it is `[String]`"),
        ("@route(\"/*rest/more\")\n  case docs(rest: [String])", "a catch-all is the last segment"),
        (
            "@route(\"/login?screen=:other\")\n  case login(startsAt: String?)",
            "`other` is no associated value",
        ),
        ("@route(\"/p/:id?key=:id\")\n  case p(id: String)", "is in the path, so it is not the query's"),
        ("@route(\"/login?screen\")\n  case login(startsAt: String?)", "a query value is `name=:label`"),
        ("@route(\"/x\")\n  @tab(\"/x?a=:b\")\n  case x(b: String?)", "has a query"),
    ];
    for (case, why) in cases {
        let found = codes(&enum_with(case));
        assert!(found.iter().any(|(_, m)| m.contains(why)), "{case}: {found:?}");
    }
}

#[test]
fn a_route_belongs_to_a_routable_enum() {
    let source = "public enum Tab {\n  @route(\"/x\")\n  case a\n}\n";
    let found = codes(source);
    assert!(found.iter().any(|(_, m)| m.contains("`Routable` enum")), "{found:?}");
}

#[test]
fn an_enum_with_raw_values_is_a_value_a_path_holds() {
    let source = "public enum Tier: String {\n  case free\n  case pro\n}\n\npublic enum Route: Routable {\n  case home\n  @route(\"/plans/:tier\")\n  case plan(tier: Tier)\n}\n";
    assert_eq!(codes(source), vec![]);
}

#[test]
fn a_redirect_is_a_path_over_a_case_with_no_values() {
    for case in [
        "@redirect(\"/\")\n  case deck",
        "@redirect(\"/settings\")\n  case old",
        "@redirect(\"/feeds/view?descriptor=trending\")\n  case legacy",
    ] {
        assert_eq!(codes(&enum_with(case)), vec![], "{case}");
    }
    let cases = [
        ("@redirect(\"home\")\n  case deck", "starts with `/`"),
        ("@redirect(\"/a//b\")\n  case deck", "empty segment"),
        ("@redirect(\"/\")\n  case deck(id: String)", "has no values"),
    ];
    for (case, why) in cases {
        let found = codes(&enum_with(case));
        assert!(found.iter().any(|(_, m)| m.contains(why)), "{case}: {found:?}");
    }
    let source = "public enum Tab {\n  @redirect(\"/\")\n  case a\n}\n";
    assert!(codes(source).iter().any(|(_, m)| m.contains("`Routable` enum")), "{source}");
}

#[test]
fn a_tab_names_its_screen_by_an_address_of_its_values() {
    for case in [
        "@route(\"/@:handle/media\")\n  @tab(\"/@:handle\")\n  case media(handle: String)",
        "@tab(\"/settings\")\n  case general",
        "@tab(\"/\")\n  case general",
    ] {
        assert_eq!(codes(&enum_with(case)), vec![], "{case}");
    }
    let cases = [
        ("@tab(\"/@:id\")\n  case media(handle: String)", "names `id`, which `media` does not hold"),
        ("@tab(\"/docs/*rest\")\n  case doc(rest: [String])", "ends in a catch-all"),
        ("@tab(\"x\")\n  case a", "starts with `/`"),
    ];
    for (case, why) in cases {
        let found = codes(&enum_with(case));
        assert!(found.iter().any(|(_, m)| m.contains(why)), "{case}: {found:?}");
    }
    let source = "public enum Tab {\n  @tab(\"/\")\n  case a\n}\n";
    assert!(codes(source).iter().any(|(_, m)| m.contains("`Routable` enum")), "{source}");
}
