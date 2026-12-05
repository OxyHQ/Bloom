/** @jest-environment jsdom */
// A stack in a Deck's panel (`PanelHistory`, the environment value `deckPanel`): its own history, kept in the panel's state, that never touches the page's
// history or pathname, and a push goes to the stack of the panel the person was using.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { $pathname, installRoutes, mount, Text, VStack } from '../index';
import { $provide, defineEnvironment } from '../environment';
import { navigationBack, navigationCanGoBack, navigationPush, navigationRoot, type PanelHistory } from '../navigator';

const table = {
  root: 'home',
  paths: { explore: '/explore', profile: '/@:handle' },
  routes: { home: [], explore: [], profile: [{ label: 'handle', type: 'String' }] },
  tabs: [],
};
const key = defineEnvironment<PanelHistory | undefined>('deckPanel', undefined);
const screen = (route: { kind: string; [label: string]: unknown }) => VStack(Text(`${route.kind}:${String(route.handle ?? '')}`));
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function panel(host: HTMLElement, history: PanelHistory) {
  return mount(
    (() => $provide([[key, history]], () => navigationRoot([], [], undefined, screen))) as never,
    host,
  );
}

beforeEach(() => {
  installRoutes(table, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
});

it('starts from the panel\'s source and keeps the page\'s history alone', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const changes: string[][] = [];
  panel(host, { source: '/explore', entries: [], change: (e) => changes.push(e) });
  expect(host.textContent).toBe('explore:');
  const length = history.length;
  host.querySelector('.bl-navigation-stack')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  navigationPush({ kind: 'profile', handle: 'nate' });
  await settle();
  expect(host.textContent).toBe('profile:nate');
  expect(changes.at(-1)).toEqual(['/explore', '/@nate']);
  expect(history.length).toBe(length);
  expect(location.pathname).toBe('/');
  expect($pathname()()).toBe('/');
  expect(navigationCanGoBack()).toBe(true);
  navigationBack();
  await settle();
  expect(host.textContent).toBe('explore:');
  expect(changes.at(-1)).toEqual(['/explore']);
  expect(navigationCanGoBack()).toBe(false);
});

it('restores the screens of its entries', () => {
  const host = document.body.appendChild(document.createElement('div'));
  panel(host, { source: '/explore', entries: ['/explore', '/@pepe'], change: () => {} });
  expect(host.textContent).toBe('profile:pepe');
});

it('sends a push to the panel the person last used, and each panel keeps its own stack', async () => {
  const a = document.body.appendChild(document.createElement('div'));
  const b = document.body.appendChild(document.createElement('div'));
  panel(a, { source: '/explore', entries: [], change: () => {} });
  panel(b, { source: '/explore', entries: [], change: () => {} });
  b.querySelector('.bl-navigation-stack')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  navigationPush({ kind: 'profile', handle: 'second' });
  await settle();
  expect(a.textContent).toBe('explore:');
  expect(b.textContent).toBe('profile:second');
  a.querySelector('.bl-navigation-stack')!.dispatchEvent(new Event('focusin', { bubbles: true }));
  navigationPush({ kind: 'profile', handle: 'first' });
  await settle();
  expect(a.textContent).toBe('profile:first');
  expect(b.textContent).toBe('profile:second');
});
