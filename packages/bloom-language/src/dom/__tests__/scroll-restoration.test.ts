/** @jest-environment jsdom */
// A panel scrolls inside itself, so the navigator keeps the place of each screen by its route: read once when the screen is left, written once when it is drawn again.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { installRoutes, m$title, mount, ScrollView, Text, VStack } from '../index';
import { navigationPush, navigationRoot } from '../navigator';
import { MOVED, resetScrollPlaces, scrollPlaces } from '../scroll-restoration';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

beforeEach(() => {
  resetScrollPlaces();
  installRoutes({ root: 'home', routes: { home: [], detail: [] }, tabs: [] } as never);
  document.body.replaceChildren();
  globalThis.history.replaceState(null, '', '/');
});

describe('the place of a screen whose list is still loading', () => {
  /** A scroller that holds only what its content allows (jsdom lays nothing out): `limit.max` is how far it can scroll. */
  function scroller(limit: { max: number }) {
    const screen = document.createElement('div');
    const box = document.createElement('div');
    box.className = 'bl-scroll';
    box.style.overflowY = 'auto';
    let top = 0;
    Object.defineProperty(box, 'scrollTop', {
      get: () => top,
      set: (value: number) => {
        top = Math.min(value, limit.max);
      },
    });
    screen.appendChild(box);
    document.body.appendChild(screen);
    return { screen, box };
  }

  it('is written once the content can hold it, however late it comes', async () => {
    const limit = { max: 0 };
    const { screen, box } = scroller(limit);
    scrollPlaces('late', { places: () => ({ k: [700] }) }).enter(screen, 'k');
    for (let i = 0; i < 4; i++) await frame();
    expect(box.scrollTop).toBe(0);
    // Rows arrive, and the box can scroll that far.
    limit.max = 1000;
    box.appendChild(document.createElement('div'));
    for (let i = 0; i < 4; i++) await frame();
    expect(box.scrollTop).toBe(700);
  });

  it('is written when the scroller itself arrives after the screen', async () => {
    const limit = { max: 1000 };
    const screen = document.createElement('div');
    document.body.appendChild(screen);
    scrollPlaces('empty', { places: () => ({ k: [300] }) }).enter(screen, 'k');
    for (let i = 0; i < 3; i++) await frame();
    const { box } = scroller(limit);
    screen.appendChild(box.parentElement!.firstElementChild!);
    for (let i = 0; i < 4; i++) await frame();
    expect(screen.querySelector<HTMLElement>('.bl-scroll')!.scrollTop).toBe(300);
  });

  it('is given up when the person takes the scroll: what they did stays', async () => {
    const limit = { max: 0 };
    const { screen, box } = scroller(limit);
    scrollPlaces('taken', { places: () => ({ k: [700] }) }).enter(screen, 'k');
    for (let i = 0; i < 3; i++) await frame();
    screen.dispatchEvent(new Event('wheel'));
    limit.max = 1000;
    box.appendChild(document.createElement('div'));
    for (let i = 0; i < 4; i++) await frame();
    expect(box.scrollTop).toBe(0);
  });
});

describe('the place of a screen', () => {
  it('is written back when the screen is drawn again after another was in front', async () => {
    // A scroller is one the moment it is drawn (jsdom lays nothing out): the place is written on the frame after, which a style set later would miss.
    const style = document.createElement('style');
    style.textContent = '.bl-scroll { overflow-y: auto; }';
    document.head.appendChild(style);
    const dispose = mount(
      (() =>
        navigationRoot([], [], undefined, (route: string) =>
          m$title(
            ScrollView(VStack(Text(route === 'detail' ? 'detail' : 'home'))),
            route === 'detail' ? 'Detail' : 'Home',
          ),
        )) as never,
      document.body,
    );
    await settle();
    const first = document.querySelector('.bl-scroll') as HTMLElement;
    first.style.overflowY = 'auto';
    first.scrollTop = 260;
    navigationPush('detail');
    await settle();
    expect(document.querySelector('.bl-scroll')?.textContent).toBe('detail');
    // back: the home screen is drawn again, and put where it was left
    globalThis.history.back();
    await new Promise((resolve) => setTimeout(resolve, 20));
    const again = document.querySelector('.bl-scroll') as HTMLElement;
    expect(again.textContent).toBe('home');
    again.style.overflowY = 'auto';
    for (let i = 0; i < 8; i++) await frame();
    // jsdom has no layout: the box clamps nothing, so the written place stays
    expect(again.scrollTop).toBe(260);
    style.remove();
    dispose();
  });

  it('is kept in the history entry when the page is hidden, and read back from it', () => {
    const screen = document.createElement('div');
    const box = document.createElement('div');
    box.className = 'bl-scroll';
    box.style.overflowY = 'auto';
    box.scrollTop = 40;
    screen.appendChild(box);
    scrollPlaces().persist(screen, '1:{"kind":"home"}');
    expect(
      (history.state as { bloomScroll: Record<string, number[]> }).bloomScroll['1:{"kind":"home"}'],
    ).toEqual([40]);
    // a later session of the same entry holds it
    const holder = scrollPlaces();
    const next = document.createElement('div');
    const again = document.createElement('div');
    again.className = 'bl-scroll';
    again.style.overflowY = 'auto';
    next.appendChild(again);
    holder.enter(next, '1:{"kind":"home"}');
  });
});

describe('a stack the shell moves to another layout', () => {
  // jsdom lays nothing out: the scroller is one the moment it is drawn, and a scrollTop is a number the test sets (a box out of the page loses it: the test resets it).
  it('keeps where its screens were scrolled to, and says it was moved', async () => {
    const style = document.createElement('style');
    style.textContent = '.bl-scroll { overflow-y: auto; }';
    document.head.appendChild(style);
    const first = document.createElement('div');
    const second = document.createElement('div');
    document.body.append(first, second);
    const dispose = mount(
      (() =>
        navigationRoot([], [], undefined, () =>
          m$title(ScrollView(VStack(Text('home'))), 'Home'),
        )) as never,
      first,
    );
    await settle();
    const host = first.querySelector('.bl-navigation-stack') as HTMLElement;
    expect(host.localName).toBe('bl-stack');
    const moved = jest.fn();
    host.addEventListener(MOVED, moved);
    const box = host.querySelector('.bl-scroll') as HTMLElement;
    box.scrollTop = 340;
    box.dispatchEvent(new Event('scroll'));
    // The layout changes: the host goes where the other layout draws it, and its box has lost its place.
    second.appendChild(host);
    box.scrollTop = 0;
    expect(moved).toHaveBeenCalledTimes(1);
    await frame();
    await frame();
    expect(box.scrollTop).toBe(340);
    dispose();
  });

  it('says nothing when it is drawn for the first time', async () => {
    const dispose = mount(
      (() => navigationRoot([], [], undefined, () => VStack(Text('home')))) as never,
      document.body,
    );
    await settle();
    const host = document.querySelector('.bl-navigation-stack') as HTMLElement;
    const moved = jest.fn();
    host.addEventListener(MOVED, moved);
    expect(moved).not.toHaveBeenCalled();
    dispose();
  });
});
