/** @jest-environment jsdom */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  $signal,
  $switch,
  Dialog,
  m$colorPreset,
  m$colorScope,
  m$documentMeta,
  m$presented,
  m$tone,
  m$topToolbar,
  m$topToolbarPlacement,
  mount,
  ScrollView,
  Text,
  TopToolbar,
  VStack,
} from '../index';
import { STYLESHEET } from '../styles.generated';
import { BACKDROP_DIM, resetBrowserChrome, throughBackdrop } from '../browser-chrome';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const LIGHT = '(prefers-color-scheme: light)';
const DARK = '(prefers-color-scheme: dark)';
const colour = (media: string) =>
  document.head
    .querySelector(`meta[name="theme-color"][media="${media}"]`)
    ?.getAttribute('content');
const chrome = () => [colour(LIGHT), colour(DARK)];
const scheme = () =>
  document.head.querySelector('meta[name="color-scheme"]')?.getAttribute('content');

/** The head `bloom build web` writes: the theme's page background in each scheme. */
function staticHead(): void {
  document.head.innerHTML = `<meta name="theme-color" content="#fafafa" media="${LIGHT}"><meta name="theme-color" content="#101010" media="${DARK}"><meta name="color-scheme" content="light dark">`;
}

beforeEach(() => {
  const html = document.createElement('html');
  html.append(document.createElement('head'), document.createElement('body'));
  document.replaceChild(html, document.documentElement);
  document.body.innerHTML = '<div id="root"></div>';
  localStorage.clear();
  resetBrowserChrome();
  staticHead();
});

const root = () => document.getElementById('root')!;

describe('the browser’s chrome', () => {
  it('keeps the static head of an app that names no colour', async () => {
    mount(() => VStack(Text('plain')), root());
    await settle();
    expect(chrome()).toEqual(['#fafafa', '#101010']);
    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(2);
  });

  it('is the page’s background in each system scheme, and follows the preset as it changes', async () => {
    const [preset, setPreset] = $signal('blue');
    mount(() => m$colorPreset(VStack(Text('app')), preset), root());
    await settle();
    const blue = chrome();
    expect(blue[0]).toMatch(/^rgb\(/);
    expect(blue[0]).not.toBe(blue[1]);
    expect(blue).not.toEqual(['#fafafa', '#101010']);
    expect(scheme()).toBe('light dark');
    // The two tags the build wrote are the ones kept: nothing is added beside them.
    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(2);
    setPreset('violet');
    await settle();
    const violet = chrome();
    expect(violet).not.toEqual(blue);
    expect(violet[0]).not.toBe(violet[1]);
  });

  it('is the chosen scheme’s in both tags, with color-scheme saying it, when the app chooses one', async () => {
    const [mode, setMode] = $signal<string | undefined>('dark');
    mount(() => m$colorScope(m$colorPreset(VStack(Text('app')), 'blue'), mode), root());
    await settle();
    const [light, dark] = chrome();
    expect(light).toBe(dark);
    expect(scheme()).toBe('dark');
    setMode('light');
    await settle();
    const [lightAgain, darkAgain] = chrome();
    expect(lightAgain).toBe(darkAgain);
    expect(lightAgain).not.toBe(dark);
    expect(scheme()).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    setMode(undefined);
    await settle();
    expect(chrome()[0]).not.toBe(chrome()[1]);
    expect(scheme()).toBe('light dark');
  });

  it('is black while a full-width toolbar over a video is the top of the window, and the page’s again once it is not', async () => {
    const toolbar = m$tone(TopToolbar('Clips'), 'onImage');
    const screen = m$topToolbarPlacement(
      m$topToolbar(ScrollView(document.createElement('video')), toolbar),
      'overlay',
    );
    root().append(screen);
    toolbar.getBoundingClientRect = () =>
      ({ top: 0, bottom: 64, width: window.innerWidth }) as DOMRect;
    await settle();
    expect(chrome()).toEqual(['#fafafa', '#101010']);
    // `watchMedia` says a video of the screen covers the toolbar's row.
    toolbar.setAttribute('data-over-media', '');
    await settle();
    expect(chrome()).toEqual(['#000000', '#000000']);
    toolbar.removeAttribute('data-over-media');
    await settle();
    expect(chrome()).toEqual(['#fafafa', '#101010']);
    // A panel's toolbar (narrower than half the window) is not the top of the window.
    toolbar.getBoundingClientRect = () =>
      ({ top: 0, bottom: 64, width: window.innerWidth / 3 }) as DOMRect;
    toolbar.setAttribute('data-over-media', '');
    await settle();
    expect(chrome()).toEqual(['#fafafa', '#101010']);
  });

  it('is what a screen says with .documentMeta("theme-color") while it is drawn', async () => {
    const [on, setOn] = $signal(0);
    mount(
      () =>
        VStack(
          $switch(
            () => on(),
            [() => m$documentMeta(Text('watch'), 'theme-color', '#123456'), () => Text('feed')],
          ),
        ),
      root(),
    );
    await settle();
    expect(chrome()).toEqual(['#123456', '#123456']);
    setOn(1);
    await settle();
    expect(chrome()).toEqual(['#fafafa', '#101010']);
  });

  it('is dimmed by a dialog’s backdrop while it is open', async () => {
    const [open, setOpen] = $signal(false);
    root().append(m$presented(Dialog(Text('Sure?')), [open, setOpen] as const));
    setOpen(true);
    await settle();
    expect(chrome()).toEqual([throughBackdrop('#fafafa'), throughBackdrop('#101010')]);
    setOpen(false);
    await settle();
    expect(chrome()).toEqual(['#fafafa', '#101010']);
  });
});

describe('the backdrop’s dim', () => {
  it('is Bloom’s one backdrop (`.bl-backdrop`) over the colour', () => {
    const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8');
    const rule = /\.bl-backdrop \{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(rule).toContain('background-color: var(--scrim-color);');
    expect(rule).toContain('backdrop-filter: var(--scrim-filter);');
    expect(STYLESHEET).toContain(
      `--scrim-color:color-mix(in srgb, #${BACKDROP_DIM.rgb.map((c) => c.toString(16).padStart(2, '0')).join('')} ${BACKDROP_DIM.alpha * 100}%, transparent)`,
    );
    expect(throughBackdrop('#ffffff')).toBe('#505050');
    expect(throughBackdrop('rgb(0 0 0)')).toBe('#0b0b0b');
    expect(throughBackdrop('light-dark(white, black)')).toBe('light-dark(white, black)');
  });
});
