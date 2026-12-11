/** @jest-environment jsdom */
import { m$colorPreset, m$colorScope, m$seed, mount, Text, VStack } from '../index';
import { PAGE_THEME_KEY, PREPAINT_ID, PREPAINT_VARS } from '../theme-prepaint';
import { resetBrowserChrome } from '../browser-chrome';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const saved = () => JSON.parse(localStorage.getItem(PAGE_THEME_KEY) ?? 'null');

beforeEach(() => {
  // A page of its own for each test: the page's colour is kept on its `<html>`.
  const html = document.createElement('html');
  html.append(document.createElement('head'), document.createElement('body'));
  document.replaceChild(html, document.documentElement);
  document.body.innerHTML = '<div id="root"></div>';
  localStorage.clear();
  resetBrowserChrome();
});

describe("the page's own colour", () => {
  it('is saved for the next load: its background and text in both schemes', async () => {
    mount(() => m$colorPreset(VStack(Text('app')), 'blue'), document.getElementById('root')!);
    await settle();
    const page = saved();
    expect(page.recipe).toEqual({ preset: 'blue' });
    expect(page.bg).toHaveLength(2);
    expect(page.bg[0]).toMatch(/^rgb\(/);
    expect(page.bg[0]).not.toBe(page.bg[1]);
    expect(page.fg[0]).not.toBe(page.fg[1]);
    expect(page.scheme).toBeUndefined();
    // Its other roles, the ones a server's first frame is drawn in (the compiler writes the same for a preset's first visit).
    expect(Object.keys(page.vars)).toEqual([...PREPAINT_VARS]);
    expect(page.vars['--card'][0]).toBe('rgb(247 249 255)');
  });

  it('is a seed, or a scheme the app chose, as well as a preset', async () => {
    mount(
      () => m$colorScope(m$seed(VStack(Text('app')), '#ff6a00'), 'dark'),
      document.getElementById('root')!,
    );
    await settle();
    const page = saved();
    expect(page.recipe).toEqual({ seed: '#ff6a00' });
    expect(page.scheme).toBe('dark');
  });

  it('is the browser’s chrome: one theme-color per system scheme, the one scheme the app chose in both', async () => {
    mount(() => m$colorPreset(VStack(Text('app')), 'blue'), document.getElementById('root')!);
    await settle();
    const metas = [...document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    expect(metas.map((m) => m.getAttribute('media'))).toEqual([
      '(prefers-color-scheme: light)',
      '(prefers-color-scheme: dark)',
    ]);
    expect(metas.map((m) => m.content)).toEqual(saved().bg);
    document.body.innerHTML = '<div id="root"></div>';
    mount(
      () => m$colorScope(m$colorPreset(VStack(Text('app')), 'blue'), 'dark'),
      document.getElementById('root')!,
    );
    await settle();
    const forced = [...document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    expect(forced).toHaveLength(2);
    expect(forced.map((m) => m.content)).toEqual([saved().bg[1], saved().bg[1]]);
  });
});

describe('the manifest’s theme-color', () => {
  it('gives way to the one the app names for its page, and stays when the app names none', async () => {
    const authored = document.createElement('meta');
    authored.setAttribute('name', 'theme-color');
    authored.setAttribute('content', '#123456');
    document.head.appendChild(authored);
    mount(() => VStack(Text('no colour')), document.getElementById('root')!);
    await settle();
    expect(authored.isConnected).toBe(true);
    mount(() => m$colorPreset(VStack(Text('app')), 'blue'), document.getElementById('root')!);
    await settle();
    expect(authored.isConnected).toBe(false);
    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(2);
  });
});

describe('the prepaint style', () => {
  it('goes when the app’s first frame is drawn, and what was saved stays when the app names the page a colour', async () => {
    const style = document.createElement('style');
    style.id = PREPAINT_ID;
    document.head.appendChild(style);
    mount(() => m$colorPreset(VStack(Text('app')), 'blue'), document.getElementById('root')!);
    await settle();
    expect(document.getElementById(PREPAINT_ID)).toBeNull();
    expect(saved().recipe.preset).toBe('blue');
  });

  it('goes with what an older version of the app saved, when this one names no colour for the page', async () => {
    jest.resetModules();
    const fresh = require('../index') as typeof import('../index');
    localStorage.setItem(
      PAGE_THEME_KEY,
      JSON.stringify({ preset: 'rose', bg: ['#fff', '#000'], fg: ['#000', '#fff'] }),
    );
    const style = document.createElement('style');
    style.id = PREPAINT_ID;
    document.head.appendChild(style);
    fresh.mount(() => fresh.VStack(fresh.Text('no colour')), document.getElementById('root')!);
    await settle();
    expect(document.getElementById(PREPAINT_ID)).toBeNull();
    expect(localStorage.getItem(PAGE_THEME_KEY)).toBeNull();
  });
});
