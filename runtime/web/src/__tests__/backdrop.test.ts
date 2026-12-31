/** @jest-environment jsdom */
// Bloom has one backdrop: every overlay (a dialog, a sheet, the media viewer) draws `.bl-backdrop` (`backdrop.ts`), over the whole
// window, and its look and its fade are declared once. No overlay draws a scrim of its own.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BACKDROP_IN_MS, BACKDROP_OUT_MS, backdropOpacity } from '../backdrop';
import { Gallery, m$fullScreenCover } from '../gallery';
import {
  BottomSheet,
  Button,
  Dialog,
  m$backdrop,
  m$background,
  m$label,
  m$onPress,
  m$presentationBackground,
  m$presented,
  m$sheet,
  mount,
  $r,
  $signal,
  Text,
  VStack,
} from '../index';

const SRC = join(__dirname, '..');
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
});

test('the backdrop’s look is declared once, in `.bl-backdrop`, from the scrim’s tokens', () => {
  const sheets = readdirSync(SRC).filter((f) => f.endsWith('.css'));
  const blurs: string[] = [];
  const washes: string[] = [];
  for (const file of sheets) {
    const css = readFileSync(join(SRC, file), 'utf8');
    for (const m of css.matchAll(/([^{}]+)\{[^}]*\}/g)) {
      const rule = m[0];
      const selector = (m[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
      if (/(?<!-webkit-)backdrop-filter: var\(--scrim-filter\)/.test(rule))
        blurs.push(`${file}: ${selector}`);
      if (rule.includes('var(--scrim-color)')) washes.push(`${file}: ${selector}`);
    }
  }
  expect(blurs).toEqual(['nodes.css: .bl-backdrop']);
  expect(washes).toEqual(['nodes.css: .bl-backdrop']);
});

test('no runtime module builds a backdrop of its own: they all take `Backdrop()`', () => {
  const own: string[] = [];
  for (const file of readdirSync(SRC).filter((f) => f.endsWith('.ts') && f !== 'backdrop.ts')) {
    const ts = readFileSync(join(SRC, file), 'utf8');
    if (/el\(\s*'[a-z]+',\s*'[^']*backdrop[^']*'\s*\)/.test(ts)) own.push(file);
  }
  expect(own).toEqual([]);
});

test('the fade is one timing: in over 280 ms, out over 150 ms, from wherever it is', () => {
  expect(BACKDROP_IN_MS).toBe(280);
  expect(BACKDROP_OUT_MS).toBe(150);
  expect(backdropOpacity(0, 1, 0)).toBe(0);
  expect(backdropOpacity(0, 1, 140)).toBeGreaterThan(0.8);
  expect(backdropOpacity(0, 1, 280)).toBe(1);
  expect(backdropOpacity(1, 0, 150)).toBe(0);
  expect(backdropOpacity(0.5, 0, 75)).toBeGreaterThan(0);
  expect(backdropOpacity(0.5, 0, 75)).toBeLessThan(0.5);
});

test('a dialog, a sheet and the media viewer each draw Bloom’s one backdrop, over the whole window', async () => {
  const app = document.createElement('div');
  document.body.appendChild(app);
  const [dialog, setDialog] = $signal(false);
  const [sheet, setSheet] = $signal(false);
  const [viewer, setViewer] = $signal(false);
  const dispose = mount(
    () => [
      m$presented(m$label(Dialog(Text('Body')), 'Panel'), [dialog, setDialog] as const),
      m$sheet(
        Button(Text('Ask')),
        sheet,
        () => BottomSheet(Text('Alia')),
        $r(() => ({ onDismiss: () => setSheet(false) })),
      ),
      m$fullScreenCover(
        Button(Text('Open')),
        [viewer, setViewer] as const,
        Gallery([{ uri: 'https://example.test/a.jpg' }]),
      ),
    ],
    app,
  );
  try {
    for (const [open, close, root] of [
      [setDialog, setDialog, '.bl-dialog-root'],
      [setSheet, setSheet, '.bl-sheet-root'],
      [setViewer, setViewer, '.bl-gallery'],
    ] as const) {
      open(true);
      await flush();
      const layer = document.querySelector<HTMLElement>(root);
      expect(layer).not.toBeNull();
      const backdrops = layer?.querySelectorAll(':scope > .bl-backdrop') ?? [];
      expect(backdrops).toHaveLength(1);
      // Over the window: a layer as large as it (fixed, inset 0), the backdrop its first child, unclipped and untransformed.
      expect(layer?.firstElementChild?.classList.contains('bl-backdrop')).toBe(true);
      expect((backdrops[0] as HTMLElement).style.transform).toBe('');
      expect((backdrops[0] as HTMLElement).style.clipPath).toBe('');
      close(false);
      await flush();
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  } finally {
    dispose();
    app.remove();
  }
});

test('a sheet can leave the page visible and still dismiss through its one modal backdrop', async () => {
  const app = document.body.appendChild(document.createElement('div'));
  const [open, setOpen] = $signal(false);
  const dispose = mount(
    () =>
      m$sheet(
        Button(Text('Open')),
        open,
        () => m$backdrop(m$presentationBackground(BottomSheet(Text('Preview')), 'black'), 'clear'),
        $r(() => ({ onDismiss: () => setOpen(false) })),
      ),
    app,
  );
  try {
    setOpen(true);
    await flush();
    const root = document.querySelector<HTMLElement>('.bl-sheet-root')!;
    const layer = root.querySelector<HTMLButtonElement>(':scope > .bl-backdrop')!;
    expect(root.classList.contains('bl-sheet-clear')).toBe(false);
    expect(layer.style.getPropertyValue('--scrim-color')).toBe('transparent');
    expect(layer.style.getPropertyValue('--scrim-filter')).toBe('none');
    layer.click();
    await flush();
    expect(open()).toBe(false);
  } finally {
    dispose();
    app.remove();
  }
});

test('a clear sheet paints no panel over the backdrop: the theme’s background a flat sheet takes is not its', () => {
  const style = document.head.appendChild(document.createElement('style'));
  style.textContent = readFileSync(join(SRC, 'dialog.css'), 'utf8');
  const root = document.body.appendChild(document.createElement('div'));
  root.className = 'bl-dialog-root bl-sheet-root bl-bottom-sheet-root bl-sheet-full bl-sheet-clear';
  root.style.setProperty('--background', 'rgb(22, 5, 42)');
  const panel = root.appendChild(document.createElement('div'));
  panel.className = 'bl-dialog';
  const flat = document.body.appendChild(document.createElement('div'));
  flat.className = 'bl-dialog-root bl-sheet-root';
  flat.style.setProperty('--background', 'rgb(22, 5, 42)');
  const flatPanel = flat.appendChild(document.createElement('div'));
  flatPanel.className = 'bl-dialog';
  try {
    expect(['transparent', 'rgba(0, 0, 0, 0)']).toContain(getComputedStyle(panel).backgroundColor);
    // The rule it outranks still paints a flat sheet that is not clear.
    expect(getComputedStyle(flatPanel).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  } finally {
    style.remove();
    root.remove();
    flat.remove();
  }
});

test('a tap on the room around a clear sheet’s content closes it, as the backdrop does; a tap on its content is the content’s', async () => {
  const app = document.createElement('div');
  document.body.appendChild(app);
  const [open, setOpen] = $signal(false);
  const steps: string[] = [];
  const dispose = mount(
    () =>
      m$sheet(
        Button(Text('Ana')),
        open,
        () =>
          m$presentationBackground(
            BottomSheet(
              VStack(
                m$background(
                  VStack(
                    m$onPress(Text('next'), () => steps.push('next')),
                    Text('Hello'),
                  ),
                  'black',
                ),
              ),
            ),
            'transparent',
          ),
        $r(() => ({ onDismiss: () => setOpen(false) })),
      ),
    app,
  );
  try {
    setOpen(true);
    await flush();
    const root = document.querySelector<HTMLElement>('.bl-sheet-root');
    expect(root?.classList.contains('bl-sheet-clear')).toBe(true);
    // The card: the view that holds both texts, painted black.
    const hello = [...(root?.querySelectorAll<HTMLElement>('*') ?? [])].find(
      (e) => e.textContent === 'Hello' && e.childElementCount === 0,
    );
    let card = hello?.parentElement ?? null;
    while (card && !card.textContent?.includes('next')) card = card.parentElement;
    expect(card && getComputedStyle(card).backgroundColor).not.toMatch(
      /^(|transparent|rgba\(0, 0, 0, 0\))$/,
    );
    // The card's own press steps; its painted face and its text take a tap without closing.
    const next = [...(card?.querySelectorAll<HTMLElement>('*') ?? [])].find(
      (e) => e.textContent === 'next',
    );
    next?.click();
    expect(steps).toEqual(['next']);
    card?.click();
    hello?.click();
    await flush();
    expect(open()).toBe(true);
    // The room around the card (the page that holds it) is the backdrop's.
    (card?.parentElement as HTMLElement).click();
    await flush();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(open()).toBe(false);
  } finally {
    dispose();
    app.remove();
  }
});
