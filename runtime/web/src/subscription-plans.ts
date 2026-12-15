// `SubscriptionPlans($plan, options)` on the DOM (ADR 0004): the kit's `SubscriptionPlans` (`src/subscription-plans/
// SubscriptionPlans.tsx`, with its `SubscriptionPrice`), a product's plan-selection body without React. Its host owns the scroll,
// the navigation and the billing; it draws, in one column 640 at most, 20 at the sides, 24 above and below and 28 between its parts:
//
// ```swift
// SubscriptionPlans($plan, {
//   productName: "Oxy One",
//   plans: cards,                      // the app's structs: id, label, subtitle, price | amount + currency + suffix, benefits
//   selectorLabel: "Choose a plan",
//   heroBackground: Image(floral),      // decorative artwork behind the hero, faded into the surface
//   controls: VStack { Segmented(…) },  // the audience and billing period, before the plan selector
//   primaryAction: { label: "Subscribe", onPress: { … } },
//   moreBenefits: { label: "Explore all benefits", onPress: { … } },
//   terms: Text("…"),
// })
// ```
//
// - **The hero**, centred: the product's name and the chosen plan's label in the primary colour (display-4, semibold, the display
//   face), its subtitle (body, the display face) and its price, 10 apart. A price is the plan's `price` text (title-2, the secondary
//   text) or its `amount` in `currency` (the plan's `locale`, else the page's) with its `suffix` (title-2, the text colour, 4 apart)
//   and its `priceDescription` 6 under it (body-2, secondary). Over artwork the hero starts 96 down, the artwork `heroBackgroundHeight`
//   (260) high behind the top of the body, its own picture faded into the surface by a mask. The artwork and the body share one grid
//   cell: no absolute placement.
//   A graphic heading leaves the emphasis to the amount (display-3, semibold) with its period on a separate line.
// - **The controls**, then the plan selector: Bloom's `Segmented` (md) of the plans' labels, centred in a row that scrolls sideways
//   when they do not fit, named `selectorLabel`. One plan is no choice: a product sold as a single plan draws no selector.
// - **The chosen plan's benefits**, 28 apart: the icon in a 40 column, 16 from its title (headline, semibold, the display face) over
//   its description (body, secondary) 6 under it; then the plain neutral `moreBenefits` button at the leading edge. With no plan
//   chosen (an unknown `plan`), `fallback` takes their place, never a fabricated plan.
// - **The footer**, 12 apart: `terms` (caption-1, secondary, centred; a view keeps its own type), the solid accent `primaryAction`
//   across the column (lg), disabled while no enabled plan is chosen, the action says so, or it is loading; then `footer`.
// - **Options are read where they change**: the parts drawn from the plans (hero, selector, benefits, footer) follow them in place;
//   the app's views (`controls`, `heroBackground`, `footer`, `fallback`) are the first read's, kept, so a control keeps its focus and
//   its state while the plans it changes are drawn again.

import { type Child, el, insert } from './core';
import { rollingText } from './content-transition';
import { m$disabled, m$label, m$onPress, m$loading, m$size, m$style, m$tint } from './modifiers';
import { type BloomElement, Button, own } from './nodes';
import { $v, effect, onCleanup, root, untrack, type Value } from './reactive';
import { Option, Segmented } from './segmented';

/** One thing a plan gives. */
export interface SubscriptionBenefit {
  readonly id: string;
  readonly title: string;
  readonly description?: string | null;
  /** Decorative: a glyph or the app's icon, hidden from assistive technology. */
  readonly icon?: Child;
}

/** A plan the selector offers. */
export interface SubscriptionPlan {
  readonly id: string;
  readonly label: string;
  /** The plan's visual title. The product and label still name its heading. */
  readonly heroTitle?: Child;
  readonly subtitle?: string | null;
  /** The price as the app words it ("Free"), drawn in the secondary text. */
  readonly price?: string | null;
  /** The price as an amount of `currency`, formatted in `locale` (the page's when none), then `suffix` and `priceDescription`. */
  readonly amount?: number | null;
  readonly currency?: string | null;
  readonly locale?: string | null;
  readonly suffix?: string | null;
  readonly priceDescription?: string | null;
  readonly benefits?: readonly SubscriptionBenefit[] | null;
  readonly disabled?: boolean | null;
}

interface Action {
  readonly label: string;
  readonly onPress?: (() => unknown) | null;
  readonly disabled?: boolean | null;
  readonly loading?: boolean | null;
}

/** What a `SubscriptionPlans` is given after its binding. */
export interface SubscriptionPlansOptions {
  readonly productName: string;
  readonly plans?: readonly SubscriptionPlan[] | null;
  readonly selectorLabel?: string | null;
  readonly heroBackground?: Child;
  readonly heroBackgroundHeight?: number | string | null;
  readonly controls?: Child;
  readonly primaryAction?: Action | null;
  readonly moreBenefits?: Action | null;
  readonly terms?: Child;
  readonly footer?: Child;
  readonly fallback?: Child;
}

const HERO_HEIGHT = 260;

const drawn = (child: Child) => child != null && child !== false;

function line(tag: keyof HTMLElementTagNameMap, cls: string, text: string): HTMLElement {
  const e = el(tag, cls);
  e.textContent = text;
  return e;
}

/** A price's amount in its currency (`formatCurrency`): the plan's locale, else the page's language. */
export function formatPlanAmount(amount: number, currency: string, locale?: string | null): string {
  const lang =
    locale || (typeof document !== 'undefined' ? document.documentElement.lang : '') || undefined;
  try {
    return new Intl.NumberFormat(lang, { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

/** Keep the price and its live region mounted between billing periods. Only the amount rolls. */
function priceIn(hero: HTMLElement) {
  const box = el('div', 'bl-plans-price');
  const reading = el('div', 'bl-plans-amount');
  const digits = el('span', 'bl-plans-amount-value');
  const suffix = el('span', 'bl-plans-amount-value bl-plans-period');
  const note = el('p', 'bl-plans-price-note');
  const words = el('p', 'bl-plans-price-text');
  const roll = rollingText(digits, true);
  reading.setAttribute('role', 'text');
  reading.setAttribute('aria-live', 'polite');
  suffix.setAttribute('aria-hidden', 'true');
  reading.appendChild(digits);
  box.appendChild(reading);
  return (plan?: SubscriptionPlan) => {
    if (plan?.amount == null || !plan.currency) {
      box.remove();
      roll('', undefined);
      if (plan?.price) {
        words.textContent = plan.price;
        hero.appendChild(words);
      } else words.remove();
      return;
    }
    words.remove();
    const amount = formatPlanAmount(plan.amount, plan.currency, plan.locale);
    roll(amount, plan.amount);
    reading.setAttribute('aria-label', [amount, plan.suffix].filter(Boolean).join(' '));
    if (plan.suffix) {
      suffix.textContent = plan.suffix;
      if (!suffix.parentNode) reading.appendChild(suffix);
    } else suffix.remove();
    if (plan.priceDescription) {
      note.textContent = plan.priceDescription;
      if (!note.parentNode) box.appendChild(note);
    } else note.remove();
    if (!box.parentNode) hero.appendChild(box);
  };
}

/** `SubscriptionPlans($plan, options)`: see the file's header. */
export function SubscriptionPlans(
  selection: readonly [Value<string>, (value: string) => unknown],
  options: Value<SubscriptionPlansOptions>,
): BloomElement {
  const host: BloomElement = el('div', 'bl-plans');
  const body = el('div', 'bl-plans-body');
  const hero = el('div', 'bl-plans-hero');
  const controls = el('div', 'bl-plans-controls');
  const selector = el('div', 'bl-plans-selector');
  const benefits = el('div', 'bl-plans-benefits');
  const footer = el('div', 'bl-plans-footer');
  body.append(hero, controls, selector, benefits, footer);
  host.appendChild(body);

  // The app's views are the first read's, made under a root of their own that outlives the runs drawing the plans (each run reads the
  // options again, and what that read makes is dropped with the run). The selector is kept the same way while the plans it offers do.
  let disposeViews = () => {};
  const views = root((dispose) => {
    disposeViews = dispose;
    const o = $v(options) ?? ({ productName: '' } as SubscriptionPlansOptions);
    return {
      heroBackground: o.heroBackground,
      controls: o.controls,
      terms: o.terms,
      footer: o.footer,
      fallback: o.fallback,
      height: o.heroBackgroundHeight,
    };
  }, true);
  let disposeSelector = () => {};
  onCleanup(() => {
    disposeViews();
    disposeSelector();
  });
  if (drawn(views.heroBackground)) {
    const art = el('div', 'bl-plans-artwork');
    art.setAttribute('aria-hidden', 'true');
    const height = views.height ?? HERO_HEIGHT;
    art.style.height = typeof height === 'number' ? `${height}px` : height;
    insert(art, views.heroBackground as Child);
    host.insertBefore(art, body);
    host.classList.add('bl-plans-art');
  }
  let title: HTMLElement | undefined;
  const subtitle = el('p', 'bl-plans-subtitle');
  const price = priceIn(hero);
  controls.hidden = !drawn(views.controls);
  if (drawn(views.controls)) insert(controls, views.controls as Child);
  let selectorFor = '';

  effect(() => {
    const o = $v(options) ?? ({ productName: '' } as SubscriptionPlansOptions);
    const plans = o.plans ?? [];
    const chosenId = String($v(selection[0]) ?? '');
    const chosen = plans.find((plan) => plan.id === chosenId);
    untrack(() => {
      // The hero: the name with the chosen plan's label, its subtitle and its price.
      const graphic = drawn(chosen?.heroTitle);
      hero.classList.toggle('bl-plans-branded', graphic);
      const heading = el(graphic ? 'div' : 'h2', 'bl-plans-title');
      if (graphic) {
        heading.setAttribute('role', 'heading');
        heading.setAttribute('aria-level', '2');
        heading.setAttribute(
          'aria-label',
          [o.productName, chosen?.label].filter(Boolean).join(' '),
        );
        const mark = el('div', 'bl-plans-mark');
        mark.setAttribute('aria-hidden', 'true');
        insert(mark, chosen?.heroTitle);
        heading.appendChild(mark);
      } else {
        heading.textContent = o.productName ?? '';
        if (chosen) {
          heading.append(' ');
          heading.appendChild(line('span', 'bl-plans-title-plan', chosen.label));
        }
      }
      if (title) title.replaceWith(heading);
      else hero.prepend(heading);
      title = heading;
      if (chosen?.subtitle) {
        subtitle.textContent = chosen.subtitle;
        if (!subtitle.parentNode) title.after(subtitle);
      } else subtitle.remove();
      price(chosen);

      // The selector, drawn again only when the plans offered change (a new audience), so its thumb slides between them.
      const key = JSON.stringify(plans.map((plan) => [plan.id, plan.label]));
      if (key !== selectorFor) {
        selectorFor = key;
        disposeSelector();
        selector.replaceChildren();
        // A selector of one plan offers no choice.
        selector.hidden = plans.length < 2;
        if (plans.length > 1) {
          const label = o.selectorLabel;
          const control = root((dispose) => {
            disposeSelector = dispose;
            const made = Segmented(selection, ...plans.map((plan) => Option(plan.id, plan.label)));
            m$size(made, 'md');
            if (label) m$label(made, label);
            return made;
          }, true);
          selector.appendChild(control);
        }
      }

      // The chosen plan's benefits, or the app's fallback.
      benefits.replaceChildren();
      if (chosen) {
        benefits.classList.remove('bl-plans-fallback');
        for (const benefit of chosen.benefits ?? []) {
          const row = el('div', 'bl-plans-benefit');
          if (drawn(benefit.icon)) {
            const icon = el('div', 'bl-plans-benefit-icon');
            icon.setAttribute('aria-hidden', 'true');
            insert(icon, benefit.icon as Child);
            row.appendChild(icon);
          }
          const copy = el('div', 'bl-plans-benefit-copy');
          copy.appendChild(line('h3', 'bl-plans-benefit-title', benefit.title));
          if (benefit.description)
            copy.appendChild(line('p', 'bl-plans-benefit-text', benefit.description));
          row.appendChild(copy);
          benefits.appendChild(row);
        }
        const more = o.moreBenefits;
        if (more) {
          const button = Button(more.label);
          m$style(button, 'plain');
          m$tint(button, 'neutral');
          m$onPress(button, more.onPress ?? null);
          button.classList.add('bl-plans-more');
          benefits.appendChild(button);
        }
      } else if (drawn(views.fallback)) {
        benefits.classList.add('bl-plans-fallback');
        insert(benefits, views.fallback as Child);
      }
      benefits.hidden = benefits.childNodes.length === 0;

      // The footer: the terms, the purchase action and the app's footer.
      footer.replaceChildren();
      if (drawn(views.terms)) {
        const terms = el('div', 'bl-plans-terms');
        if (typeof views.terms === 'string') terms.textContent = views.terms;
        else insert(terms, views.terms as Child);
        footer.appendChild(terms);
      }
      const action = o.primaryAction;
      if (action) {
        const off = !chosen || !!chosen.disabled || !!action.disabled || !!action.loading;
        const button = Button(action.label);
        m$style(button, 'solid');
        m$tint(button, 'accent');
        m$size(button, 'lg');
        m$disabled(button, off);
        if (action.loading) m$loading(button, true);
        m$onPress(button, off ? null : (action.onPress ?? null));
        button.classList.add('bl-plans-action');
        footer.appendChild(button);
      }
      if (drawn(views.footer)) {
        const end = el('div', 'bl-plans-end');
        insert(end, views.footer as Child);
        footer.appendChild(end);
      }
      footer.hidden = footer.childNodes.length === 0;
    });
  });
  return own(host, {});
}
