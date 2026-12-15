// `SubscriptionPlans($plan, { … })` on Android: the kit's `SubscriptionPlans` (`src/subscription-plans/SubscriptionPlans.tsx`, with its
// `SubscriptionPrice`), as the DOM's `subscription-plans.ts` draws it. A product's plan-selection body; its host owns the scroll, the
// navigation and the billing. One column 640 at most, 20 at the sides, 24 above and below, 28 between its parts:
//
// - the hero, centred: the product's name and the chosen plan's label in the primary colour (display-4, semibold, the display face), its
//   subtitle (body, the display face) and its price, 10 apart. A price is the plan's worded `price` (title-2, secondary) or its `amount`
//   in `currency` with its `suffix` (title-2 in Inter, 4 apart) and its `priceDescription` 6 under it (body-2, secondary). Over artwork
//   the hero starts 96 down, the artwork `heroHeight` (260) high behind the top of the body, faded into the surface;
// - the app's controls, then the plan selector: Bloom's `Segmented` (md) of the plans' labels, centred, scrolling sideways when wide
//   (none for a single plan, which offers no choice);
// - the chosen plan's benefits 28 apart (the icon in a 40 column, 16 from its title, headline semibold in the display face, over its
//   description, body, secondary, 6 under it), then the plain neutral more-benefits button; with no plan chosen, `fallback`;
// - the footer, 12 apart: the terms (caption-1, secondary, centred), the solid accent purchase action across the column (lg), disabled
//   while no enabled plan is chosen, the action says so, or it is loading; then `footer`.
package so.oxy.bloom.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding
import java.text.NumberFormat
import java.util.Currency
import java.util.Locale

/** One thing a plan gives: its title, its line, and a decorative icon. */
class SubscriptionBenefit(
  val id: String,
  val title: String,
  val description: String? = null,
  val icon: (@Composable () -> Unit)? = null,
)

/** A plan the selector offers: worded (`price`) or an amount of a currency with its period and description. */
class SubscriptionPlan(
  val id: String,
  val label: String,
  val subtitle: String? = null,
  val price: String? = null,
  val amount: Double? = null,
  val currency: String? = null,
  val locale: String? = null,
  val suffix: String? = null,
  val priceDescription: String? = null,
  val benefits: List<SubscriptionBenefit> = emptyList(),
  val disabled: Boolean = false,
  val heroTitle: (@Composable () -> Unit)? = null,
)

/** A button the body draws: the purchase action, or the more-benefits link. */
class SubscriptionAction(
  val label: String,
  val onPress: (() -> Unit)? = null,
  val disabled: Boolean = false,
  val loading: Boolean = false,
)

/** A price's amount in its currency: the plan's locale, else the device's. */
fun formatPlanAmount(amount: Double, currency: String, locale: String? = null): String =
  runCatching {
    val format = NumberFormat.getCurrencyInstance(if (locale.isNullOrEmpty()) Locale.getDefault() else Locale.forLanguageTag(locale))
    format.currency = Currency.getInstance(currency)
    format.format(amount)
  }.getOrElse { "$amount $currency" }

/** The fade of the artwork into the surface: the kit's mask, opaque at the top to clear at the bottom. */
private val ArtworkFade = Brush.verticalGradient(
  0f to Color.Black,
  0.28f to Color.Black.copy(alpha = 0.62f),
  0.58f to Color.Black.copy(alpha = 0.14f),
  1f to Color.Transparent,
)

@Composable @androidx.compose.ui.UiComposable
fun SubscriptionPlans(
  selection: Binding<String>,
  productName: String,
  plans: List<SubscriptionPlan> = emptyList(),
  selectorLabel: String? = null,
  heroBackground: (@Composable () -> Unit)? = null,
  heroHeight: Int = 260,
  controls: (@Composable () -> Unit)? = null,
  primaryAction: SubscriptionAction? = null,
  moreBenefits: SubscriptionAction? = null,
  terms: String? = null,
  termsContent: (@Composable () -> Unit)? = null,
  footer: (@Composable () -> Unit)? = null,
  fallback: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val chosen = plans.firstOrNull { it.id == selection.get() }
  val display = BloomFonts.displayFace
  Box(modifier.widthIn(max = 640.dp).fillMaxWidth()) {
    if (heroBackground != null) {
      Box(
        Modifier
          .fillMaxWidth()
          .height(heroHeight.dp)
          .clipToBounds()
          .clearAndSetSemantics {}
          .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
          .drawWithContent {
            drawContent()
            drawRect(ArtworkFade, blendMode = BlendMode.DstIn)
          },
      ) { heroBackground() }
    }
    Column(
      Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 24.dp),
      verticalArrangement = Arrangement.spacedBy(28.dp),
    ) {
      // A mark leaves the typographic emphasis to the amount, with the period on its own line.
      val branded = chosen?.heroTitle != null
      val heroTop = when {
        heroBackground == null -> 0.dp
        branded -> 56.dp
        else -> 96.dp
      }
      Column(
        Modifier.fillMaxWidth().padding(top = heroTop),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(if (branded) 20.dp else 10.dp),
      ) {
        if (chosen?.heroTitle != null) {
          Box(Modifier.clearAndSetSemantics {
            heading()
            contentDescription = "$productName ${chosen.label}"
          }) { chosen.heroTitle() }
        } else {
          val title = if (chosen == null) {
            listOf(TextRun(productName))
          } else {
            listOf(TextRun("$productName "), TextRun(chosen.label, color = Colors.primary))
          }
          Text(
            title,
            font = Font.display4,
            weight = FontWeight.SemiBold,
            textAlign = TextAlignment.center,
            modifier = Modifier.semantics { heading() },
          )
        }
        chosen?.subtitle?.let {
          Text(it, font = Font.body.copy(fontFamily = display), textAlign = TextAlignment.center)
        }
        if (chosen != null) PlanPrice(chosen)
      }
      controls?.invoke()
      // A selector of one plan offers no choice.
      if (plans.size > 1) {
        Row(
          Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).let { row ->
            if (selectorLabel == null) row else row.semantics { contentDescription = selectorLabel }
          },
          horizontalArrangement = Arrangement.Center,
        ) {
          Segmented(selection, *plans.map { plan -> @Composable { Option(plan.id, plan.label) } }.toTypedArray(), size = ControlSize.md)
        }
      }
      if (chosen != null) {
        Column(verticalArrangement = Arrangement.spacedBy(28.dp)) {
          chosen.benefits.forEach { benefit ->
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.Top) {
              if (benefit.icon != null) {
                Box(Modifier.width(40.dp).heightIn(min = 40.dp).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
                  benefit.icon.invoke()
                }
              }
              Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                  benefit.title,
                  font = Font.headline.copy(fontFamily = display),
                  weight = FontWeight.SemiBold,
                  modifier = Modifier.semantics { heading() },
                )
                benefit.description?.let { Text(it, font = Font.body, foreground = Colors.muted) }
              }
            }
          }
          moreBenefits?.let { more ->
            Button(more.label, onPress = more.onPress, style = ButtonStyle.plain, tint = Tone.neutral)
          }
        }
      } else {
        fallback?.invoke()
      }
      if (terms != null || termsContent != null || primaryAction != null || footer != null) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
          if (termsContent != null) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { termsContent() }
          } else if (terms != null) {
            Text(terms, font = Font.caption1, foreground = Colors.muted, textAlign = TextAlignment.center, modifier = Modifier.fillMaxWidth())
          }
          primaryAction?.let { action ->
            val off = chosen == null || chosen.disabled || action.disabled || action.loading
            CompositionLocalProvider(LocalDisabled provides off) {
              Button(
                action.label,
                onPress = if (off) null else action.onPress,
                size = ButtonSize.lg,
                style = ButtonStyle.solid,
                tint = Tone.accent,
                loading = action.loading,
                modifier = Modifier.fillMaxWidth(),
              )
            }
          }
          footer?.invoke()
        }
      }
    }
  }
}

/** `SubscriptionPrice`: the amount and its period, one reading for TalkBack, the description under it; or the worded price. */
@Composable @androidx.compose.ui.UiComposable
private fun PlanPrice(plan: SubscriptionPlan) {
  val amount = plan.amount
  val currency = plan.currency
  if (amount != null && currency != null) {
    val formatted = formatPlanAmount(amount, currency, plan.locale)
    val inter = Font.title2.copy(fontFamily = null)
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
      val branded = plan.heroTitle != null
      val reading = Modifier.clearAndSetSemantics {
        contentDescription = listOfNotNull(formatted, plan.suffix).joinToString(" ")
      }
      val price: @Composable () -> Unit = {
        Text(
          formatted, font = if (branded) Font.display3 else inter, monospacedDigit = true,
          weight = if (branded) FontWeight.SemiBold else FontWeight.Normal,
          textAlign = TextAlignment.center,
          contentTransition = if (Environment.accessibilityReduceMotion) null else ContentTransition.numeric,
          contentTransitionValue = amount,
        )
      }
      if (branded) {
        Column(reading, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
          price()
          plan.suffix?.let { Text(it, font = Font.body, foreground = Colors.muted, textAlign = TextAlignment.center) }
        }
      } else {
        Row(reading, horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
          price()
          plan.suffix?.let { Text(it, font = inter, monospacedDigit = true) }
        }
      }
      plan.priceDescription?.let { Text(it, font = Font.body2, foreground = Colors.muted, textAlign = TextAlignment.center) }
    }
  } else if (plan.price != null) {
    Text(plan.price, font = Font.title2.copy(fontFamily = null), foreground = Colors.muted, textAlign = TextAlignment.center, modifier = Modifier.fillMaxWidth())
  }
}
