/** @jest-environment jsdom */
// Three parts of Oxy's design on the DOM: a grouped row's title weight (`.titleWeight`), the outline Button's one-pixel border in the
// theme's `border` with no fill (a Chip's `outline` too), and the small chip (`Chip(…).size(.sm)`: the Button's `xs`, its label at medium).

import {
  $signal,
  Chip,
  GroupedSectionItem,
  m$size,
  m$style,
  m$titleWeight,
  m$toggle,
  mount,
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

test(".titleWeight(.regular) draws a grouped row's title in a weight of Text's set; without it the title keeps its 500", async () => {
  const { host, dispose } = mounted(() => [
    GroupedSectionItem('Email'),
    m$titleWeight(GroupedSectionItem('Phone'), 'regular'),
  ]);
  const [plain, regular] = [...host.querySelectorAll<HTMLElement>('.bl-item-title')];
  expect(plain!.style.fontWeight).toBe('');
  expect(STYLESHEET).toMatch(/\.bl-item-title\{font-size:15px;line-height:20px;font-weight:500;/);
  expect(regular!.style.fontWeight).toBe('400');
  dispose();
  const [weight, setWeight] = $signal('regular');
  const live = mounted(() => m$titleWeight(GroupedSectionItem('Address'), weight));
  const title = live.host.querySelector('.bl-item-title') as HTMLElement;
  expect(title.style.fontWeight).toBe('400');
  setWeight('semibold');
  await Promise.resolve();
  expect(title.style.fontWeight).toBe('600');
  live.dispose();
});

test('an outline Button is no fill and the theme border, one pixel, in every tone; no other style draws one', () => {
  for (const tone of ['neutral', 'accent', 'danger']) {
    const paint = paintOf('outline', tone);
    expect(paint).toContain(`--bl-b-outline-${tone}:transparent;`);
    expect(paint).toContain(`--bl-b-outline-${tone}-bw:1px;`);
    expect(paint).not.toContain(`--bl-b-outline-${tone}-bd:rgba(0, 0, 0, 0)`);
    expect(paint).not.toContain('shadow');
  }
  // The neutral tone's border is the theme's `border` role in both schemes (the same colour as every tone's).
  const border = paintOf('outline', 'neutral').match(/-bd:([^;]+);/)![1];
  expect(paintOf('outline', 'accent')).toContain(`-bd:${border};`);
  for (const style of ['solid', 'subtle']) expect(paintOf(style, 'accent')).toContain('-bw:0px;');
});

test('an outline Chip is the outline Button; the small chip is the Button’s xs with its label at medium', () => {
  const [on, setOn] = $signal(false);
  const { host, dispose } = mounted(() => [
    m$style(Chip('Read only'), 'outline'),
    m$toggle(m$size(Chip('Draft'), 'sm'), [on, setOn]),
    m$size(Chip('Autonomous'), 'md'),
  ]);
  const [outline, small, medium] = [...host.querySelectorAll<HTMLElement>('.bl-chip')];
  const button = (chip: HTMLElement) => chip.querySelector(':scope > .bl-button') as HTMLElement;
  expect(button(outline!).classList.contains('bl-button-outline')).toBe(true);
  expect(small!.classList.contains('bl-chip-sm')).toBe(true);
  expect(button(small!).classList.contains('bl-button-xs')).toBe(true);
  expect(button(small!).classList.contains('bl-button-compact')).toBe(false);
  expect(medium!.classList.contains('bl-chip-sm')).toBe(false);
  expect(button(medium!).classList.contains('bl-button-compact')).toBe(true);
  expect(STYLESHEET).toMatch(
    /\.bl-button-xs\{--bl-btn-height:24px;height:24px;[^}]*font-size:12px;line-height:16px;/,
  );
  expect(STYLESHEET).toContain('.bl-chip-sm>.bl-button{font-weight:500}');
  dispose();
});
