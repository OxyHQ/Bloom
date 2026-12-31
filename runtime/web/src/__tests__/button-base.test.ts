/** @jest-environment jsdom */
// The one Button base on the DOM (ADR 0015, the owner's rule of 2026-12-13): every Button but a plain one is the toolbar's glass with its
// light rim, whatever its style, and its style and tint choose only the glass's tint and the label's ink; a Chip is that Button. And the
// small chip (`Chip(…).size(.sm)`: the Button's `xs`, its label at medium).

import {
  $signal,
  Button,
  ButtonGroup,
  Chip,
  m$font,
  m$size,
  m$style,
  m$tint,
  m$toggle,
  mount,
  Text,
} from '../index';
import { STYLESHEET } from '../styles.generated';

function mounted(build: () => unknown): { host: HTMLElement; dispose: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(build as never, host);
  return {
    host,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

/** The page's paint of one style and tone (`/*needs:bl-button,<style>,<tone>*\/`), its first rung. */
const paintOf = (style: string, tone: string) =>
  STYLESHEET.split(`/*needs:bl-button,${style},${tone}*/`)[1]!.split('\n')[0]!;

test('every Button but a plain one is the glass base the toolbar group stands on; its style only tints it', () => {
  const group = ButtonGroup(Button(Text('Insights')));
  expect(group.classList.contains('bl-glass')).toBe(true);
  for (const style of ['solid', 'subtle', 'outline', 'glass', 'glassProminent']) {
    for (const tone of ['neutral', 'accent', 'danger']) {
      const button = m$tint(m$style(Button(Text('Edit profile')), style), tone);
      // The same base as the group's island: the glass class, no flat material, no border of its own, no inline paint.
      expect({ style, tone, glass: button.classList.contains('bl-glass') }).toEqual({
        style,
        tone,
        glass: true,
      });
      expect(button.classList.contains('bl-material')).toBe(false);
      expect(button.getAttribute('style') ?? '').toBe('');
      expect(paintOf(style, tone)).toContain(`--bl-b-${style}-${tone}-bw:0px;`);
      expect(paintOf(style, tone)).not.toContain('shadow');
    }
  }
  const plain = m$style(Button(Text('More')), 'plain');
  expect(plain.classList.contains('bl-glass')).toBe(false);
  expect(plain.classList.contains('bl-material')).toBe(false);
  // The tint: a toned solid, glassProminent or subtle veils the glass in its own colour; a neutral one, glass and outline do not.
  const css = STYLESHEET.replace(/\s+/g, ' ');
  expect(css).toMatch(
    /\.bl-button\.bl-glass:is\(\.bl-button-solid,\.bl-button-glassProminent,\.bl-button-subtle\):not\(\.bl-tone-neutral,:disabled,\[aria-disabled="?true"?\]\)[^{]*\{--glass-tint: ?var\(--bl-btn-bg\); ?--glass-veil: ?var\(--glass-tinted-veil\)/,
  );
  expect(css).not.toMatch(/\.bl-button-outline[^{]*\{[^}]*--glass-tint/);
  // Disabled is the original's disabled paint on the same base: the palette's disabled tint, not a fade.
  expect(css).toMatch(
    /\.bl-button\.bl-glass:is\(:disabled,\[aria-disabled="?true"?\]\)\{--glass-tint: ?var\(--bl-btn-d\); ?--glass-veil: ?var\(--glass-tinted-veil\)/,
  );
  // The flat material's button rules are gone: no Button paints `--bl-fill` from its palette under a pseudo-element of its own.
  expect(css).not.toMatch(/\.bl-button:not\(\.bl-surface\)\{ ?--bl-fill/);
});

test('an outline Chip is the outline Button on the glass base; the small chip is the Button’s xs with its label at medium', () => {
  const [on, setOn] = $signal(false);
  const { host, dispose } = mounted(() => [
    m$style(Chip('Read only'), 'outline'),
    m$toggle(m$size(Chip('Draft'), 'sm'), [on, setOn]),
    m$size(Chip('Autonomous'), 'md'),
  ]);
  const [outline, small, medium] = [...host.querySelectorAll<HTMLElement>('.bl-chip')];
  const button = (chip: HTMLElement) => chip.querySelector(':scope > .bl-button') as HTMLElement;
  expect(button(outline!).classList.contains('bl-button-outline')).toBe(true);
  expect(button(outline!).classList.contains('bl-glass')).toBe(true);
  expect(small!.classList.contains('bl-chip-sm')).toBe(true);
  expect(button(small!).classList.contains('bl-button-xs')).toBe(true);
  expect(button(small!).classList.contains('bl-button-compact')).toBe(false);
  expect(medium!.classList.contains('bl-chip-sm')).toBe(false);
  expect(button(medium!).classList.contains('bl-button-compact')).toBe(true);
  expect(STYLESHEET).toMatch(
    /\.bl-button-xs\{--bl-btn-height:var\(--bl-control-xs\);height:var\(--bl-control-xs\);[^}]*font-size:12px;line-height:16px;/,
  );
  expect(STYLESHEET).toContain('.bl-chip-sm>.bl-button{font-weight:500}');
  dispose();
});

test("only a plain label inherits the button's type size", () => {
  const plain = Button(Text('Done'));
  const number = Button(m$font(Text('8'), 'title-2'));
  const selector = '.bl-button-label > .bl-text:where(:not([data-bl-font]))';
  expect(plain.querySelector(selector)).not.toBeNull();
  expect(number.querySelector(selector)).toBeNull();
  expect(number.querySelector('[data-bl-font="title-2"]')).not.toBeNull();
  expect(STYLESHEET).toContain(selector.replaceAll(' ', '') + '{font:inherit;');
});
