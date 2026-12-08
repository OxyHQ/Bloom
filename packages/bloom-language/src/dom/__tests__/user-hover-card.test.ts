/** @jest-environment jsdom */
// `UserHoverCard` on the DOM (`user-hover-card.ts`): the profile a hover card presents. Its blocks, the identity as a button whose siblings are the action
// and the footer (a press on them never opens the profile), the badge beside the handle, the skeleton in the card's own geometry, and options read where they change.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { $r, $signal, Button, Text, UserHoverCard } from '../index';

const flush = async () => {
  await Promise.resolve();
};
const q = (card: HTMLElement, selector: string) => card.querySelector<HTMLElement>(selector);

afterEach(() => {
  document.body.innerHTML = '';
});

const full = {
  avatar: 'https://example.test/ada.png',
  username: 'ada',
  bio: 'Analyst of engines',
  stats: [
    { label: 'Followers', value: '1.2K' },
    { label: 'Following', value: '34' },
  ],
};

test('draws the identity, the bio, the stats and the footer, in that order', () => {
  const card = UserHoverCard('Ada Lovelace', { ...full, footer: Text('Activity') });
  document.body.append(card);
  const blocks = Array.from(card.children).map((c) => c.className);
  expect(blocks).toEqual([
    'bl-user-card-head',
    expect.stringContaining('bl-user-card-bio'),
    'bl-user-card-stats',
    'bl-user-card-footer',
  ]);
  expect(q(card, '.bl-user-card-display')?.textContent).toBe('Ada Lovelace');
  expect(q(card, '.bl-user-card-username')?.textContent).toBe('@ada');
  expect(q(card, '.bl-avatar img')?.getAttribute('src')).toBe('https://example.test/ada.png');
  const tiles = Array.from(card.querySelectorAll('.bl-user-card-stat')).map((t) => t.textContent);
  expect(tiles).toEqual(['1.2KFollowers', '34Following']);
  expect(card.hasAttribute('aria-busy')).toBe(false);
});

test('the identity is a button named "Name (@handle)" with a profile press, and the action and footer are not inside it', () => {
  const pressed = jest.fn();
  const action = Button(Text('Follow'));
  const footer = Text('Activity');
  const card = UserHoverCard('Ada Lovelace', { ...full, onPressProfile: pressed, action, footer });
  document.body.append(card);
  const identity = q(card, '.bl-user-card-identity') as HTMLButtonElement;
  expect(identity.tagName).toBe('BUTTON');
  expect(identity.getAttribute('aria-label')).toBe('Ada Lovelace (@ada)');
  identity.click();
  expect(pressed).toHaveBeenCalledTimes(1);
  expect(identity.contains(action)).toBe(false);
  expect(identity.contains(footer)).toBe(false);
  // A press on the action reaches nothing of the profile.
  action.click();
  expect(pressed).toHaveBeenCalledTimes(1);
  // The action comes after the identity, so it paints above it.
  const head = q(card, '.bl-user-card-head')!;
  expect(Array.from(head.children).map((c) => c.className)).toEqual([
    'bl-user-card-identity',
    'bl-user-card-action',
  ]);
});

test('with no press the identity is plain content, not a button', () => {
  const card = UserHoverCard('Ada', full);
  expect(q(card, '.bl-user-card-identity')?.tagName).toBe('DIV');
});

test('the badge sits after the handle, and renders for a person with no handle', () => {
  const badge = Text('B');
  const withHandle = UserHoverCard('Ada', { ...full, badge });
  expect(q(withHandle, '.bl-user-card-handle')?.lastElementChild?.className).toBe(
    'bl-user-card-badge',
  );
  const none = UserHoverCard('Ada', { badge: Text('B') });
  expect(q(none, '.bl-user-card-username')).toBeNull();
  expect(q(none, '.bl-user-card-badge')).not.toBeNull();
});

test('a card with no bio, stats or handle draws only what it has', () => {
  const card = UserHoverCard('Ada', {});
  expect(q(card, '.bl-user-card-bio')).toBeNull();
  expect(q(card, '.bl-user-card-stats')).toBeNull();
  expect(q(card, '.bl-user-card-handle')).toBeNull();
  // Initials stand in for a picture.
  expect(q(card, '.bl-avatar-initials')?.textContent).toBe('A');
});

test("loading draws the skeleton in the card's own geometry, busy, with no action or footer", () => {
  const loading = UserHoverCard('ada', {
    loading: true,
    action: Button(Text('Follow')),
    footer: Text('Activity'),
  });
  document.body.append(loading);
  expect(loading.getAttribute('aria-busy')).toBe('true');
  expect(q(loading, '.bl-user-card-action')).toBeNull();
  expect(q(loading, '.bl-user-card-footer')).toBeNull();
  const blocks = (card: HTMLElement) =>
    Array.from(card.children).map((c) =>
      ['bl-user-card-head', 'bl-user-card-bio', 'bl-user-card-stats'].find((k) =>
        c.classList.contains(k),
      ),
    );
  const loaded = UserHoverCard('ada', full);
  // The same blocks, in the same order: the head, the bio, the stats.
  expect(blocks(loading)).toEqual(['bl-user-card-head', 'bl-user-card-bio', 'bl-user-card-stats']);
  expect(blocks(loaded)).toEqual(['bl-user-card-head', 'bl-user-card-bio', 'bl-user-card-stats']);
  // The disc is the avatar's 48px, the two stat tiles are the loaded card's two.
  expect(loading.querySelectorAll('.bl-user-card-stat')).toHaveLength(2);
  expect(q(loading, '.bl-user-card-disc')).not.toBeNull();
  const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
  expect(css).toMatch(/\.bl-user-card-disc \{\s*width: 48px;\s*height: 48px;/);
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

test('a cover puts the avatar in a ring over its bottom edge', () => {
  const card = UserHoverCard('Ada', { ...full, cover: 'https://example.test/cover.png' });
  expect(card.classList.contains('bl-user-card-covered')).toBe(true);
  expect(q(card, '.bl-user-card-cover > img')?.getAttribute('src')).toBe(
    'https://example.test/cover.png',
  );
  expect(q(card, '.bl-user-card-avatar')?.classList.contains('bl-user-card-ringed')).toBe(true);
});

test("inside a hover card's panel it paints no surface of its own, and on its own it is the surface", () => {
  const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
  expect(css).toMatch(/\.bl-user-card \{[^}]*gap: 12px;[^}]*width: 286px;/);
  expect(css).toMatch(/\.bl-hover-card-panel \.bl-user-card \{\s*border: 0;[^}]*background: none;/);
  // Its own gutters, so the cover runs to the edges: the panel has no inset around it, and nothing in the card has a margin or an absolute position.
  expect(css).toMatch(
    /\.bl-floating\.bl-hover-card-panel\.bl-surface:has\(> \.bl-user-card\) \{\s*padding: 0;/,
  );
  const card = css.slice(
    css.indexOf('/*needs:bl-user-card*/'),
    css.indexOf('/*end*/', css.indexOf('/*needs:bl-user-card*/')),
  );
  expect(card).not.toMatch(/margin|position: absolute/);
});

test('the verified tick follows the name', () => {
  const card = UserHoverCard('Ada', { verified: true });
  expect(q(card, '.bl-user-card-name')?.lastElementChild?.className).toContain(
    'bl-user-card-verified',
  );
});
