//! `SubscriptionPlans` on the Kotlin backend: the plan's binding, then its options as the runtime's parameters (the app's plans and their
//! benefits as `SubscriptionPlan` and `SubscriptionBenefit`, the views as composable lambdas, the actions as `SubscriptionAction`).

fn package(source: &str) -> std::path::PathBuf {
    let name = std::thread::current().name().unwrap_or("test").replace("::", "-");
    let root =
        std::env::temp_dir().join(format!("bloom-native-subscription-plans-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Plans");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Plans\",\n  platforms: [.android(26)],\n  targets: [.module(\"Plans\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Plans.bloom"), source).expect("source");
    root
}

const SOURCE: &str = r#"struct Benefit {
  let id: String
  let title: String
  var description: String? = none
  var icon: View? = none
}

struct Card {
  let id: String
  let label: String
  var heroTitle: View? = none
  var subtitle: String? = none
  var price: String? = none
  var amount: Double? = none
  var currency: String? = none
  var suffix: String? = none
  var priceDescription: String? = none
  var benefits: [Benefit] = []
}

public struct Plans: View {
  @State private var plan = "Pro"
  @State private var annual = false
  public var body: some View {
    let cards = [
      Card(id: "Free", label: "Free", price: "Free"),
      Card(id: "Pro", label: "Pro", heroTitle: Icon(.star), amount: annual ? 24.0 : 29.99, currency: "USD", suffix: "/month",
           benefits: [Benefit(id: "c", title: "Credits", description: "For the API.", icon: Icon(.star))]),
    ]
    SubscriptionPlans($plan, {
      productName: "Oxy One",
      plans: cards,
      selectorLabel: "Choose a plan",
      controls: Segmented($annual, Option(false, "Monthly"), Option(true, "Annual")),
      primaryAction: { label: "Coming soon", disabled: true, onPress: {} },
      moreBenefits: { label: "Explore all benefits", onPress: {} },
      terms: "A preview.",
    })
  }
}
"#;

#[test]
fn subscription_plans_takes_its_options_as_the_runtimes_parameters() {
    let root = package(SOURCE);
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    for expected in [
        "SubscriptionPlans(Binding({ plan }, { plan = it })",
        "productName = \"Oxy One\"",
        "plans = cards.map { p__ -> SubscriptionPlan(id = p__.id, label = p__.label, heroTitle = p__.heroTitle, subtitle = p__.subtitle, price = p__.price, amount = p__.amount?.toDouble(), currency = p__.currency, suffix = p__.suffix, priceDescription = p__.priceDescription, benefits = p__.benefits.map { b__ -> SubscriptionBenefit(id = b__.id, title = b__.title, description = b__.description, icon = b__.icon) }) }",
        "selectorLabel = \"Choose a plan\"",
        "primaryAction = SubscriptionAction(label = \"Coming soon\", disabled = true, onPress = ",
        "moreBenefits = SubscriptionAction(label = \"Explore all benefits\", onPress = ",
        "terms = \"A preview.\"",
        "controls = ",
    ] {
        assert!(text.contains(expected), "{expected}\n{text}");
    }
}
