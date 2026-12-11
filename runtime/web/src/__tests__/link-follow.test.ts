/** @jest-environment jsdom */
// A plain click on a link to an address of the app moves the page's stack (`navigator.ts`, `followLink`), never a load of the whole
// page: a `.link(href)` with no press of its own, an absolute URL of this origin, and any other `<a href>` of the page. Another origin,
// a path no route names, a modified click and a `target` are the browser's.

import { installRoutes, m$link, mount, Text, VStack } from '../index';
import { navigationRoot } from '../navigator';
import { traversed } from './traversal';

const table = {
  root: 'home',
  routes: {
    home: [],
    u: [{ label: 'handle', type: 'String' }],
    hashtag: [{ label: 'tag', type: 'String' }],
  },
  tabs: [],
};

type Route = { kind: string; handle?: string; tag?: string };
const screen = (route: Route) => {
  const view = VStack(
    Text(`${route.kind}:${route.handle ?? route.tag ?? ''}`),
    m$link(Text('Pepe'), '/u/pepe'),
    m$link(Text('Absolute'), `${location.origin}/u/ana`),
    m$link(Text('Elsewhere'), 'https://elsewhere.example/u/x'),
    m$link(Text('Nowhere'), '/no/such/page'),
  );
  view.classList.add('screen');
  const raw = document.createElement('a');
  raw.href = '/hashtag/bloom';
  raw.textContent = '#bloom';
  raw.className = 'raw';
  view.appendChild(raw);
  return view;
};

const front = () =>
  document.querySelector<HTMLElement>('.bl-navigation-screen:not([hidden]) .screen')
    ?.firstElementChild?.textContent;
const linkTo = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('.bl-navigation-screen:not([hidden]) a')].find(
    (a) => a.textContent === text,
  )!;

function click(target: Element, init: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  target.dispatchEvent(event);
  return event;
}

let dispose: () => void;
beforeEach(async () => {
  installRoutes(table as never, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
  await traversed();
});
afterEach(() => dispose());

it('follows a .link to an address of the app through the stack', async () => {
  const event = click(linkTo('Pepe').querySelector('span') ?? linkTo('Pepe'));
  await traversed();
  expect(event.defaultPrevented).toBe(true);
  expect(location.pathname).toBe('/u/pepe');
  expect(front()).toBe('u:pepe');
});

it('follows an absolute URL of this origin in the app, in this tab', async () => {
  expect(linkTo('Absolute').hasAttribute('target')).toBe(false);
  const event = click(linkTo('Absolute'));
  await traversed();
  expect(event.defaultPrevented).toBe(true);
  expect(front()).toBe('u:ana');
});

it('follows any other link of the page (Markdown’s, a page’s own HTML)', async () => {
  const event = click(document.querySelector('.bl-navigation-screen:not([hidden]) a.raw')!);
  await traversed();
  expect(event.defaultPrevented).toBe(true);
  expect(front()).toBe('hashtag:bloom');
});

it('leaves to the browser another origin, a path no route names, a modified click and a target', async () => {
  // jsdom says it cannot load those pages: the browser's own, which is what this asks for.
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(linkTo('Elsewhere').getAttribute('target')).toBe('_blank');
  expect(click(linkTo('Elsewhere')).defaultPrevented).toBe(false);
  expect(click(linkTo('Nowhere')).defaultPrevented).toBe(false);
  expect(click(linkTo('Pepe'), { metaKey: true }).defaultPrevented).toBe(false);
  expect(click(linkTo('Pepe'), { button: 1 }).defaultPrevented).toBe(false);
  const raw = document.querySelector('.bl-navigation-screen:not([hidden]) a.raw')!;
  raw.setAttribute('target', '_blank');
  expect(click(raw).defaultPrevented).toBe(false);
  await traversed();
  expect(front()).toBe('home:');
  quiet.mockRestore();
});
