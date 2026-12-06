//! `@route("/@:handle")` above a `Routable` enum's case prints as written, on its own line, and formatting is stable.

#[test]
fn a_cases_route_prints_above_it_and_stays() {
    let source = "public enum Route: Routable {\n  case home\n  @route(\"/@:handle\")\n  case gemie(handle: String)\n  @route(\"/agents/new\")\n  case agentNew\n}\n";
    let out = bloom_fmt::format(source, "Route.bloom").expect("formats");
    assert_eq!(out, source);
    assert_eq!(bloom_fmt::format(&out, "Route.bloom").expect("formats again"), out);
}
