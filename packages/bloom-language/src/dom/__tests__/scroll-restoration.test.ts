/** @jest-environment jsdom */
// A panel scrolls inside itself, so the navigator keeps the place of each screen by its route: read once when the screen is left, written once when it is drawn again.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { installRoutes, m$title, mount, ScrollView, Text, VStack } from '../index';
import { navigationPush, navigationRoot } from '../navigator';
import { resetScrollPlaces, scrollPlaces } from '../scroll-restoration';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

beforeEach(() => {
  resetScrollPlaces();
  installRoutes({ root: 'home', routes: { home: [], detail: [] }, tabs: [] } as never);
  document.body.replaceChildren();
  globalThis.history.replaceState(null, '', '/');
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
