/** @jest-environment jsdom */
// Glass at rest costs nothing: once drawn, no glass surface (a glass button, a group's island, `.glass()`, `.blur()`, the bottom bar's
// capsule) schedules an animation frame or runs an animation, and no rule of the material animates forever. The material is the theme's
// filter, drawn by the compositor; anything that moves on it (a press, a fold) is started by its trigger and ends.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BottomBar,
  Button,
  ButtonGroup,
  barTab,
  Icon,
  m$blur,
  m$glass,
  m$shape,
  m$style,
  Text,
} from '../index';
import { STYLESHEET } from '../styles.generated';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 300));

test('no glass surface schedules frames or animations once it is drawn', async () => {
  const frames = jest.spyOn(window, 'requestAnimationFrame');
  const animate = jest.fn(() => ({ cancel() {}, finished: Promise.resolve() }));
  (Element.prototype as unknown as { animate: unknown }).animate = animate;
  const glassButton = () => m$shape(m$style(Button(Icon('')), 'glass'), 'circle');
  document.body.append(
    glassButton(),
    ButtonGroup(glassButton(), glassButton()),
    ButtonGroup(Button(Text('Share'))),
    m$glass(Text('glass')),
    m$blur(Text('island')),
    BottomBar(barTab('Home', 'home', 'M0 0'), barTab('Read', 'read', 'M0 1')),
  );
  await settle();
  // What building them asked for has run; at rest nothing more is asked.
  frames.mockClear();
  animate.mockClear();
  await settle();
  await settle();
  expect(frames).not.toHaveBeenCalled();
  expect(animate).not.toHaveBeenCalled();
  frames.mockRestore();
});

test('no rule of the glass material animates forever', () => {
  const css = [STYLESHEET, readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8')]
    .join('\n')
    .replace(/\s+/g, ' ');
  const glass = /\.bl-(material|glass|blur|surface|button-glass|button-group|bottom-tabs)(?![\w-])/;
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!glass.test(m[1] ?? '')) continue;
    const body = m[2] ?? '';
    expect(/animation[^;]*infinite/.test(body) ? `${m[1]}: ${body}` : '').toBe('');
    expect(/animation-iteration-count:\s*infinite/.test(body) ? `${m[1]}: ${body}` : '').toBe('');
  }
});
