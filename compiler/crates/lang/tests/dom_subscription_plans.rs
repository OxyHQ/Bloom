//! `SubscriptionPlans($plan, { … })` on the DOM: the runtime's node over the chosen plan's binding, its options (the app's plans, the
//! controls, the purchase action, the more-benefits link, the terms) a record it reads where they change, no longer B0960.

use bloom_lang::{Options, compile};

#[test]
fn subscription_plans_is_the_runtimes_node_over_the_plan_binding_and_its_options() {
    let source = r#"struct Benefit {
  let id: String
  let title: String
  var description: String? = none
}

struct Plan {
  let id: String
  let label: String
  var subtitle: String? = none
  var amount: Double? = none
  var currency: String? = none
  var suffix: String? = none
  var benefits: [Benefit] = []
}

public struct Plans: View {
  @State private var plan = "Pro"
  @State private var annual = false
  public var body: some View {
    SubscriptionPlans($plan, {
      productName: "Oxy One",
      plans: [Plan(id: "Pro", label: "Pro", amount: annual ? 24.0 : 29.99, currency: "USD", suffix: "/month", benefits: [Benefit(id: "c", title: "Credits")])],
      selectorLabel: "Choose a plan",
      controls: Segmented($annual, Option(false, "Monthly"), Option(true, "Annual")),
      primaryAction: { label: "Coming soon", disabled: true, onPress: {} },
      moreBenefits: { label: "Explore all benefits", onPress: {} },
      terms: "A preview.",
    })
  }
}
"#;
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, "Plans.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for expected in
        ["SubscriptionPlans([plan, setPlan] as const", "productName:", "selectorLabel:", "primaryAction:"]
    {
        assert!(out.code.contains(expected), "{expected}\n{}", out.code);
    }
}
