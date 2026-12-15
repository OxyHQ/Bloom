/** @jest-environment jsdom */
// `SubscriptionPlans` on the DOM (`subscription-plans.ts`): the kit's plan-selection body. The hero (the name with the chosen plan's label, its
// subtitle and price), the controls, the selector, the chosen plan's benefits or the fallback, the terms and the purchase action, and the
// options read where they change while the app's own views are kept.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { $r, $signal, root, Segmented, Option, SubscriptionPlans, Text } from '../index';

const flush = async () => {
  await Promise.resolve();
};
/** The app has a press once the control's mark of it is painted (`choice.ts`): a frame, or the wait a page without frames gets. */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));
const q = (e: HTMLElement, selector: string) => e.querySelector<HTMLElement>(selector);
const texts = (e: HTMLElement, selector: string) =>
  Array.from(e.querySelectorAll<HTMLElement>(selector)).map((n) => n.textContent);

afterEach(() => {
  document.body.innerHTML = '';
});

const plans = (annual = false) => [
  {
    id: 'Free',
    label: 'Free',
    subtitle: 'More possibilities.',
    price: 'Free',
    benefits: [{ id: 'c', title: 'Pay as you go' }],
  },
  {
    id: 'Pro',
    label: 'Pro',
    subtitle: 'More possibilities.',
    amount: annual ? 24 : 29.99,
    currency: 'USD',
    locale: 'en-US',
    suffix: '/month',
    priceDescription: annual ? '$287.90 billed annually' : null,
    benefits: [
      {
        id: 'credits',
        title: '10,000 credits every month',
        description: 'For Alia and the Oxy API.',
        icon: Text('*'),
      },
      { id: 'storage', title: '100 GB of shared storage' },
    ],
  },
];

test('draws the hero, the selector, the chosen plan’s benefits and the footer, in that order', () => {
  const [plan, setPlan] = $signal('Pro');
  const pressed = jest.fn();
  const view = SubscriptionPlans([plan, setPlan], {
    productName: 'Oxy One',
    plans: plans(),
    selectorLabel: 'Choose a plan',
    primaryAction: { label: 'Subscribe', onPress: pressed },
    moreBenefits: { label: 'Explore all benefits', onPress: () => {} },
    terms: 'A preview.',
  });
  document.body.append(view);
  expect(
    Array.from(q(view, '.bl-plans-body')?.children ?? [])
      .filter((c) => !(c as HTMLElement).hidden)
      .map((c) => c.className),
  ).toEqual(['bl-plans-hero', 'bl-plans-selector', 'bl-plans-benefits', 'bl-plans-footer']);
  expect(q(view, '.bl-plans-title')?.textContent).toBe('Oxy One Pro');
  expect(q(view, '.bl-plans-title-plan')?.textContent).toBe('Pro');
  expect(q(view, '.bl-plans-subtitle')?.textContent).toBe('More possibilities.');
  expect(texts(view, '.bl-plans-amount-value')).toEqual(['$29.99', '/month']);
  expect(q(view, '.bl-plans-amount')?.getAttribute('aria-label')).toBe('$29.99 /month');
  expect(q(view, '.bl-segmented')?.getAttribute('aria-label')).toBe('Choose a plan');
  expect(texts(view, '.bl-segment')).toEqual(['Free', 'Pro']);
  expect(texts(view, '.bl-plans-benefit-title')).toEqual([
    '10,000 credits every month',
    '100 GB of shared storage',
  ]);
  expect(texts(view, '.bl-plans-benefit-text')).toEqual(['For Alia and the Oxy API.']);
  expect(q(view, '.bl-plans-benefit-icon')?.getAttribute('aria-hidden')).toBe('true');
  expect(q(view, '.bl-plans-more')?.textContent).toBe('Explore all benefits');
  expect(q(view, '.bl-plans-terms')?.textContent).toBe('A preview.');
  const action = q(view, '.bl-plans-action') as HTMLButtonElement;
  expect(action.textContent).toBe('Subscribe');
  action.click();
  expect(pressed).toHaveBeenCalledTimes(1);
});

test('a worded price is the secondary text, and a press on a segment chooses its plan', async () => {
  const [plan, setPlan] = $signal('Pro');
  const view = SubscriptionPlans([plan, setPlan], {
    productName: 'Oxy One',
    plans: plans(),
    selectorLabel: 'Plan',
  });
  document.body.append(view);
  (view.querySelectorAll<HTMLButtonElement>('.bl-segment')[0] as HTMLButtonElement).click();
  await painted();
  expect(plan()).toBe('Free');
  expect(q(view, '.bl-plans-title')?.textContent).toBe('Oxy One Free');
  expect(q(view, '.bl-plans-price-text')?.textContent).toBe('Free');
  expect(q(view, '.bl-plans-amount')).toBeNull();
});

test('a plan can replace its visible name with a mark while retaining one named heading', async () => {
  const [plan, setPlan] = $signal('plus');
  const mark = Text('+');
  const view = SubscriptionPlans([plan, setPlan], {
    productName: 'Example',
    plans: [
      { id: 'plus', label: 'Plus', heroTitle: mark, subtitle: 'More features' },
      { id: 'free', label: 'Free' },
    ],
  });
  document.body.append(view);
  const titles = () => view.querySelectorAll('.bl-plans-hero > :is(h2, [role="heading"])');
  expect(titles()).toHaveLength(1);
  expect(q(view, '.bl-plans-hero.bl-plans-branded')).not.toBeNull();
  expect(titles()[0]?.getAttribute('aria-label')).toBe('Example Plus');
  expect(titles()[0]?.getAttribute('aria-level')).toBe('2');
  expect(q(view, '.bl-plans-title [aria-hidden="true"]')?.contains(mark)).toBe(true);
  expect(q(view, '.bl-plans-subtitle')?.textContent).toBe('More features');
  setPlan('free');
  await flush();
  expect(titles()).toHaveLength(1);
  expect(q(view, '.bl-plans-hero.bl-plans-branded')).toBeNull();
  expect(titles()[0]?.textContent).toBe('Example Free');
  expect(view.contains(mark)).toBe(false);
  setPlan('plus');
  await flush();
  expect(titles()).toHaveLength(1);
  expect(titles()[0]?.contains(mark)).toBe(true);
});

test('with no plan chosen the fallback stands in for the benefits and the purchase action is disabled', () => {
  const [plan, setPlan] = $signal('Gone');
  const pressed = jest.fn();
  const view = SubscriptionPlans([plan, setPlan], {
    productName: 'Oxy One',
    plans: plans(),
    fallback: Text('No plans right now'),
    primaryAction: { label: 'Subscribe', onPress: pressed },
  });
  document.body.append(view);
  expect(q(view, '.bl-plans-title')?.textContent).toBe('Oxy One');
  expect(q(view, '.bl-plans-benefits')?.textContent).toBe('No plans right now');
  const action = q(view, '.bl-plans-action') as HTMLButtonElement;
  expect(action.disabled || action.getAttribute('aria-disabled') === 'true').toBe(true);
  action.click();
  expect(pressed).not.toHaveBeenCalled();
});

test('the plans follow the state they read, and the app’s controls are the same nodes after it changes', async () => {
  const [annual, setAnnual] = $signal(false);
  const [plan, setPlan] = $signal('Pro');
  const view = root(() =>
    SubscriptionPlans(
      [plan, setPlan],
      $r(() => ({
        productName: 'Oxy One',
        plans: plans(annual()),
        controls: Segmented(
          [annual, setAnnual] as const,
          Option(false, 'Monthly'),
          Option(true, 'Annual'),
        ),
        heroBackground: Text('art'),
      })),
    ),
  );
  document.body.append(view);
  const control = q(view, '.bl-plans-controls .bl-segmented');
  expect(view.classList.contains('bl-plans-art')).toBe(true);
  expect(q(view, '.bl-plans-artwork')?.style.height).toBe('260px');
  (
    view.querySelectorAll<HTMLButtonElement>(
      '.bl-plans-controls .bl-segment',
    )[1] as HTMLButtonElement
  ).click();
  await painted();
  expect(annual()).toBe(true);
  expect(texts(view, '.bl-plans-amount-value')).toEqual(['$24.00', '/month']);
  expect(q(view, '.bl-plans-price-note')?.textContent).toBe('$287.90 billed annually');
  expect(q(view, '.bl-plans-controls .bl-segmented')).toBe(control);
  expect(q(view, '.bl-plans-controls .bl-segment[aria-checked="true"]')?.textContent).toBe(
    'Annual',
  );
});

test('the price rolls up and down in place, keeping one localized announcement and respecting reduced motion', async () => {
  const animate = HTMLElement.prototype.animate;
  const media = window.matchMedia;
  const incoming: string[] = [];
  let reduce = false;
  HTMLElement.prototype.animate = function (this: HTMLElement, frames: Keyframe[]) {
    if (this.classList.contains('bl-roll-glyph') && frames[0]?.opacity === 0)
      incoming.push(String(frames[0].translate));
    return { onfinish: null } as unknown as Animation;
  } as never;
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
  })) as typeof window.matchMedia;
  try {
    const [annual, setAnnual] = $signal(false);
    const [plan, setPlan] = $signal('plus');
    const amount = () => (annual() ? 45.99 : 4.99);
    const period = () => (annual() ? '/Jahr' : '/Monat');
    const localized = () =>
      new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(amount());
    const view = SubscriptionPlans(
      [plan, setPlan],
      $r(() => ({
        productName: 'Product',
        plans: [
          {
            id: 'plus',
            label: 'Plus',
            amount: amount(),
            currency: 'EUR',
            locale: 'de-DE',
            suffix: period(),
          },
        ],
      })),
    );
    document.body.append(view);
    const region = q(view, '.bl-plans-amount');
    const check = () => {
      expect(q(view, '.bl-plans-amount')).toBe(region);
      expect(region?.getAttribute('aria-label')).toBe(`${localized()} ${period()}`);
      expect(region?.querySelectorAll('.bl-sr-only')).toHaveLength(0);
      expect(texts(view, '.bl-roll-glyph:not([data-leaving])').join('')).toBe(localized());
      expect(q(view, '.bl-plans-amount-value:last-child')?.textContent).toBe(period());
    };
    check();
    expect(incoming).toEqual([]);
    setAnnual(true);
    await flush();
    check();
    expect(incoming).toContain('0 100%');
    incoming.length = 0;
    setAnnual(false);
    await flush();
    check();
    expect(incoming).toContain('0 -100%');
    incoming.length = 0;
    reduce = true;
    setAnnual(true);
    await flush();
    check();
    expect(incoming).toEqual([]);
    expect(q(view, '[data-leaving]')).toBeNull();
  } finally {
    HTMLElement.prototype.animate = animate;
    window.matchMedia = media;
  }
});

test('nodes.css draws it in flow: no absolute placement, the artwork and the body in one grid cell', () => {
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8');
  const part = css.slice(
    css.indexOf('/*needs:bl-plans*/'),
    css.indexOf('/*end*/', css.indexOf('/*needs:bl-plans*/')),
  );
  expect(part).toContain('grid-area: 1 / 1');
  expect(part).not.toMatch(/position:\s*absolute|z-index|margin:\s*[1-9a]/);
});

test('a product sold as a single plan draws no selector: one plan is no choice', () => {
  const [plan, setPlan] = $signal('Plus');
  const view = SubscriptionPlans([plan, setPlan], {
    productName: 'Mention',
    plans: [{ id: 'Plus', label: 'Plus', price: 'Coming soon' }],
    selectorLabel: 'Plan',
    primaryAction: { label: 'Subscribe', onPress: () => {} },
  });
  document.body.append(view);
  expect(q(view, '.bl-plans-selector')?.hidden).toBe(true);
  expect(q(view, '.bl-segmented')).toBeNull();
  expect(q(view, '.bl-plans-title')?.textContent).toBe('Mention Plus');
  expect((q(view, '.bl-plans-action') as HTMLButtonElement).disabled).toBe(false);
});
