/** @jest-environment jsdom */
// `UserHoverCard` on the DOM (`user-hover-card.ts`): the profile a hover card presents. Its blocks (the avatar's row with the action at its end, the
// name and handle, the bio, the counts, the footer), the identity as a button whose siblings are the action and the footer (a press on them never opens
// the profile), the badge after the name, counts that open their lists, the skeleton in the card's own geometry, and options read where they change.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { $r, $signal, Button, Text, UserHoverCard } from '../index';

const flush = async () => {
  await Promise.resolve();
};
const q = (card: HTMLElement, selector: string) => card.querySelector<HTMLElement>(selector);
const css = () => readFileSync(join(__dirname, '../nodes.css'), 'utf8');
const cardCss = () => {
  const all = css();
  const start = all.indexOf('/*needs:bl-user-card*/');
  return all.slice(start, all.indexOf('/*end*/', start));
};

afterEach(() => {
  document.body.innerHTML = '';
});

const full = {
  avatar: 'https://example.test/ada.png',
  username: 'ada',
  bio: 'Analyst of engines',
  stats: [
    { label: 'Following', value: '461' },
    { label: 'Followers', value: '11M' },
  ],
};

test('draws the avatar row, the name and handle, the bio, the counts and the footer, in that order', () => {
  const card = UserHoverCard('Ada Lovelace', { ...full, footer: Text('Followed by Charles') });
  document.body.append(card);
  const blocks = Array.from(card.children).map((c) => c.className);
  expect(blocks).toEqual([
    'bl-user-card-head',
    'bl-user-card-identity',
    expect.stringContaining('bl-user-card-bio'),
    'bl-user-card-stats',
    'bl-user-card-footer',
  ]);
  expect(q(card, '.bl-user-card-display')?.textContent).toBe('Ada Lovelace');
  expect(q(card, '.bl-user-card-username')?.textContent).toBe('@ada');
  expect(q(card, '.bl-avatar img')?.getAttribute('src')).toBe('https://example.test/ada.png');
  const counts = Array.from(card.querySelectorAll('.bl-user-card-stat')).map((t) => t.textContent);
  expect(counts).toEqual(['461Following', '11MFollowers']);
  expect(card.hasAttribute('aria-busy')).toBe(false);
});

test('the avatar is 64 at the start of its row and the action at its far end', () => {
  const action = Button(Text('Follow'));
  const card = UserHoverCard('Ada', { ...full, action });
  const head = q(card, '.bl-user-card-head')!;
  expect(Array.from(head.children).map((c) => c.className)).toEqual([
    'bl-user-card-avatar',
    'bl-user-card-action',
  ]);
  expect(q(card, '.bl-avatar')?.style.getPropertyValue('--bl-avatar')).toBe('64px');
  expect(cardCss()).toMatch(/\.bl-user-card-head \{[^}]*justify-content: space-between;/);
});

test('the identity is a button named "Name (@handle)" with a profile press, the avatar takes it too, and the action and footer are not inside it', () => {
  const pressed = jest.fn();
  const action = Button(Text('Follow'));
  const footer = Text('Followed by Charles');
  const card = UserHoverCard('Ada Lovelace', { ...full, onPressProfile: pressed, action, footer });
  document.body.append(card);
  const identity = q(card, '.bl-user-card-identity') as HTMLButtonElement;
  expect(identity.tagName).toBe('BUTTON');
  expect(identity.getAttribute('aria-label')).toBe('Ada Lovelace (@ada)');
  identity.click();
  expect(pressed).toHaveBeenCalledTimes(1);
  q(card, '.bl-user-card-avatar')!.click();
  expect(pressed).toHaveBeenCalledTimes(2);
  expect(identity.contains(action)).toBe(false);
  expect(identity.contains(footer)).toBe(false);
  // A press on the action reaches nothing of the profile.
  action.click();
  expect(pressed).toHaveBeenCalledTimes(2);
});

test('with no press the identity is plain content, not a button', () => {
  const card = UserHoverCard('Ada', full);
  expect(q(card, '.bl-user-card-identity')?.tagName).toBe('DIV');
});

test('a count with a press is a button that opens it; one without is plain content', () => {
  const following = jest.fn();
  const card = UserHoverCard('Ada', {
    stats: [
      { label: 'Following', value: '461', onPress: following },
      { label: 'Followers', value: '11M' },
    ],
  });
  const [first, second] = Array.from(card.querySelectorAll<HTMLElement>('.bl-user-card-stat'));
  expect(first?.tagName).toBe('BUTTON');
  first?.click();
  expect(following).toHaveBeenCalledTimes(1);
  expect(second?.tagName).toBe('DIV');
});

test('the badge follows the name, and renders for a person with no handle', () => {
  const withHandle = UserHoverCard('Ada', { ...full, badge: Text('B') });
  expect(q(withHandle, '.bl-user-card-name')?.lastElementChild?.className).toBe(
    'bl-user-card-badge',
  );
  const none = UserHoverCard('Ada', { badge: Text('B') });
  expect(q(none, '.bl-user-card-username')).toBeNull();
  expect(q(none, '.bl-user-card-badge')).not.toBeNull();
});

test("the bio is text, or the app's own view of it", () => {
  const text = UserHoverCard('Ada', { bio: 'Analyst' });
  expect(q(text, '.bl-user-card-bio')?.textContent).toBe('Analyst');
  const view = Text('Analyst of @babbage');
  const rich = UserHoverCard('Ada', { bio: view });
  expect(q(rich, '.bl-user-card-bio')?.contains(view)).toBe(true);
});

test('a card with no bio, stats or handle draws only what it has', () => {
  const card = UserHoverCard('Ada', {});
  expect(q(card, '.bl-user-card-bio')).toBeNull();
  expect(q(card, '.bl-user-card-stats')).toBeNull();
  expect(q(card, '.bl-user-card-username')).toBeNull();
  // Initials stand in for a picture.
  expect(q(card, '.bl-avatar-initials')?.textContent).toBe('A');
});

test("loading draws the skeleton in the card's own geometry, busy, with no action or footer", () => {
  const loading = UserHoverCard('ada', {
    loading: true,
    action: Button(Text('Follow')),
    footer: Text('Followed by Charles'),
  });
  document.body.append(loading);
  expect(loading.getAttribute('aria-busy')).toBe('true');
  expect(q(loading, '.bl-user-card-action')).toBeNull();
  expect(q(loading, '.bl-user-card-footer')).toBeNull();
  const keys = [
    'bl-user-card-head',
    'bl-user-card-identity',
    'bl-user-card-bio',
    'bl-user-card-stats',
  ];
  const blocks = (card: HTMLElement) =>
    Array.from(card.children).map((c) => keys.find((k) => c.classList.contains(k)));
  // The same blocks, in the same order.
  expect(blocks(loading)).toEqual(keys);
  expect(blocks(UserHoverCard('ada', full))).toEqual(keys);
  expect(q(loading, '.bl-user-card-disc')).not.toBeNull();
  expect(cardCss()).toMatch(/\.bl-user-card-disc \{\s*width: 64px;\s*height: 64px;/);
});

test('options that read state are drawn again in place when they change: the skeleton becomes the person', async () => {
  const [loading, setLoading] = $signal(true);
  const card = UserHoverCard(
    $r(() => 'Ada'),
    $r(() => ({ ...full, loading: loading() })),
  );
  document.body.append(card);
  expect(card.getAttribute('aria-busy')).toBe('true');
  setLoading(false);
  await flush();
  expect(card.hasAttribute('aria-busy')).toBe(false);
  expect(q(card, '.bl-user-card-display')?.textContent).toBe('Ada');
  expect(document.body.firstElementChild).toBe(card);
});

test("inside a hover card's panel it paints no surface of its own, and on its own it is the surface; all in the flow", () => {
  expect(cardCss()).toMatch(
    /\.bl-user-card \{[^}]*gap: 12px;[^}]*width: 300px;[^}]*padding: 16px;/,
  );
  expect(css()).toMatch(
    /\.bl-hover-card-panel:not\(\.bl-hover-card-bare\) \.bl-user-card \{\s*border: 0;[^}]*background: none;/,
  );
  // Its own inset: the panel has none around it, and nothing in the card has a margin, a position or a layer.
  expect(css()).toMatch(
    /\.bl-floating\.bl-hover-card-panel\.bl-surface:has\(> \.bl-user-card\) \{\s*padding: 0;/,
  );
  expect(cardCss()).not.toMatch(/margin|position:|z-index/);
});

test('the verified tick follows the name', () => {
  const card = UserHoverCard('Ada', { verified: true });
  expect(q(card, '.bl-user-card-name')?.lastElementChild?.className).toContain(
    'bl-user-card-verified',
  );
});

test("a cover can be the app's own view: it fills the band in place of a picture, and the skeleton keeps it", () => {
  const view = Text('banner');
  const card = UserHoverCard('Ada', { ...full, cover: view });
  expect(card.classList.contains('bl-user-card-covered')).toBe(true);
  const band = q(card, '.bl-user-card-head > .bl-user-card-cover')!;
  expect(Array.from(band.children)).toEqual([view]);
  expect(q(card, '.bl-user-card-cover > img')).toBeNull();
  expect(cardCss()).toMatch(/\.bl-user-card-cover > :not\(img\) \{\s*width: 100%;\s*height: 100%;/);
  const loading = UserHoverCard('Ada', { cover: Text('b'), loading: true });
  expect(q(loading, '.bl-user-card-head > .bl-user-card-cover')).not.toBeNull();
});

test('a cover is the banner across the top, the avatar over its foot cut out of it with a gap and the action under it; an empty one is the popover fill', () => {
  const action = Button(Text('Follow'));
  const card = UserHoverCard('Ada', { ...full, cover: 'https://example.test/banner.png', action });
  expect(card.classList.contains('bl-user-card-covered')).toBe(true);
  const head = q(card, '.bl-user-card-head')!;
  expect(Array.from(head.children).map((c) => c.className)).toEqual([
    'bl-user-card-cover bl-cutout',
    'bl-user-card-avatar',
    'bl-user-card-action',
  ]);
  expect(q(card, '.bl-user-card-cover > img')?.getAttribute('src')).toBe(
    'https://example.test/banner.png',
  );
  const fill = UserHoverCard('Ada', { ...full, cover: '' });
  expect(q(fill, '.bl-user-card-cover')).not.toBeNull();
  expect(q(fill, '.bl-user-card-cover > img')).toBeNull();
  // The skeleton keeps the band, so the card does not jump when the person arrives.
  const loading = UserHoverCard('Ada', { cover: '', loading: true });
  expect(q(loading, '.bl-user-card-head > .bl-user-card-cover')).not.toBeNull();
  expect(q(UserHoverCard('Ada', full), '.bl-user-card-cover')).toBeNull();
  // The band runs to the card's edges (the gutters are the head's grid columns) and its bottom padding is the sides'.
  expect(cardCss()).toMatch(/\.bl-user-card-covered \{\s*padding: 0 0 16px;/);
  expect(cardCss()).toMatch(/grid-template-columns: 16px auto minmax\(0, 1fr\) auto 16px;/);
  // The gap round the avatar is the band's cutout (70 across, centred 16 + 35 in, on the band's 88 foot): room round the
  // avatar, never a ring painted in the card's fill.
  expect(cardCss()).toMatch(
    /\.bl-user-card-cover \{[^}]*--bl-cut-d: 70px;[^}]*--bl-cut-x: 51px;[^}]*--bl-cut-y: 88px;/,
  );
  expect(cardCss()).toMatch(/\.bl-user-card-covered \.bl-user-card-avatar \{[^}]*padding: 3px;/);
  expect(cardCss()).not.toMatch(/\.bl-user-card-covered \.bl-user-card-avatar \{[^}]*background/);
});
