/** @jest-environment jsdom */
// A `ButtonGroup` only arranges Buttons (`docs/toolbar-contract.md` §7): a Button in it is the Button alone, at the control size the group
// stands at, and the island is exactly that high. The geometry is the stylesheet's (jsdom lays nothing out), so these read its rules.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Button, ButtonGroup, Text, m$size, m$style, m$separated } from '../index';

const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ');

/** Every rule of the stylesheet (at-rules' bodies flattened): its selector list and its declarations. */
const rules: { selector: string; body: string }[] = [];
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const selector = m[1]!.replace(/^.*@media[^{]*\{/, '').trim();
  rules.push({ selector, body: m[2]!.trim() });
}
const declarations = (body: string) =>
  body
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()] as const);
/** A selector list's selectors (a comma inside `:is(…)` or `:not(…)` is not a separator). */
const selectors = (list: string) => {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '(') depth++;
    else if (list[i] === ')') depth--;
    else if (list[i] === ',' && depth === 0) {
      out.push(list.slice(from, i).trim());
      from = i + 1;
    }
  }
  out.push(list.slice(from).trim());
  return out;
};
const ruleFor = (selector: string) => {
  const found = rules.find((r) => selectors(r.selector).includes(selector));
  if (!found) throw new Error(`no rule for ${selector}`);
  return new Map(declarations(found.body));
};

describe('a ButtonGroup', () => {
  it('stands at a control size of the same scale as a Button: regular by default, and in a top toolbar', () => {
    expect(ruleFor('.bl-button-group').get('--bl-group-h')).toBe('var(--bl-control-regular)');
    expect(ruleFor('.bl-button-group').get('height')).toBe('var(--bl-group-h)');
    // A group beside a top toolbar's glass buttons stands at their size (never a fixed 44, which was 8 taller than the bar's 36 glass
    // circles under a fine pointer: Mention Home's notifications in a one-button group).
    expect(ruleFor('.bl-top-toolbar .bl-button-group').get('--bl-group-h')).toBe(
      'var(--bl-control-regular)',
    );
    for (const size of ['compact', 'regular', 'large', 'xs', 'sm', 'md', 'lg', 'xl'])
      expect(ruleFor(`.bl-group-${size}`).get('--bl-group-h')).toBe(`var(--bl-control-${size})`);
  });

  it("takes an ActionBar as a segment: no bleed past the island, the group's height", () => {
    const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain(
      '.bl-button-group > .bl-actionbar { width: auto; height: var(--bl-group-h); margin-inline: 0; }',
    );
  });

  it('adds no room of its own around its Buttons: no padding, no border, no fixed px height', () => {
    for (const r of rules) {
      // The island's own rules (the hairline is a layer of a segment, not room).
      if (/::(before|after)/.test(r.selector)) continue;
      if (
        !/\.bl-button-group(?![\w-])(?!\s*>)/.test(r.selector) &&
        !/\.bl-group-(xs|sm|md|lg|floating|vertical)\b/.test(r.selector)
      )
        continue;
      for (const [prop, value] of declarations(r.body)) {
        expect(prop).not.toMatch(/^(padding|border-width|border)$/);
        if (prop === 'height') expect(value).not.toMatch(/\dpx/);
      }
    }
  });

  it("lets its Buttons keep their own geometry: a rule for a Button in a group sets only the island's shares", () => {
    // What the group shares with a Button in it: its body (the palette's variables, the background, the shadow, the material's layers),
    // the edges segments side by side share (no target past the island) and the control size it stands at. Never a width, a padding, a
    // label inset, a font: those are the Button's own, the same alone or grouped.
    const allowed = new Set([
      '--bl-fill',
      '--bl-btn-bg',
      '--bl-btn-bd',
      '--bl-btn-bw',
      '--bl-btn-fg',
      '--bl-btn-d',
      '--bl-btn-dfg',
      'height',
      'min-width',
      'min-height',
      'max-height',
      'background',
      'box-shadow',
      'display',
    ]);
    const segment =
      /\.bl-button-group(?::not\(\.bl-group-separated\))?\s*>\s*(\.bl-menu-trigger\s*>\s*)?(:is\([^)]*)?\.bl-button(?![\w-])/;
    let seen = 0;
    for (const r of rules) {
      if (!selectors(r.selector).some((s) => segment.test(s))) continue;
      // The selected pill a chosen Button stands on is the island's own (a layer under the rim), not the Button's geometry.
      if (r.selector.includes('.bl-pressed')) continue;
      seen++;
      for (const [prop, value] of declarations(r.body)) {
        expect(allowed.has(prop) ? prop : `${prop} (in ${r.selector})`).toBe(prop);
        if (prop === 'height') expect(value).toBe('var(--bl-group-h)');
        if (prop === 'display') expect(value).toBe('none');
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('separates surfaces while retaining controls and the size shared by labelled and menu buttons', () => {
    const play = m$size(Button(Text('Play')), 'sm');
    const info = m$style(Button(Text('Info')), 'glass');
    const group = ButtonGroup(play, info);
    expect(group.classList.contains('bl-glass')).toBe(true);
    m$separated(group);
    expect(group.matches('.bl-group-separated:not(.bl-surface, .bl-glass)')).toBe(true);
    expect(info.classList.contains('bl-glass')).toBe(true);
    expect(ruleFor('.bl-group-separated').get('gap')).toBe('var(--bl-toolbar-gap)');
    for (const path of ['.bl-button.bl-button', '.bl-menu-trigger > .bl-button.bl-button']) {
      const rule = ruleFor(`:root .bl-button-group > ${path}`);
      for (const prop of ['height', 'min-height', 'max-height'])
        expect(rule.get(prop)).toBe('var(--bl-group-h)');
      expect(rule.has('--bl-btn-fg')).toBe(false);
    }
    m$separated(group, false);
    expect(group.matches('.bl-surface.bl-glass:not(.bl-group-separated)')).toBe(true);
    expect([...group.children].filter((e) => e.matches('.bl-button'))).toEqual([play, info]);
  });

  it('a text label is drawn as the Button draws it', () => {
    const group = ButtonGroup(Button(Text('Ask Alia')));
    expect(group.querySelector(':scope > .bl-button > .bl-button-label > .bl-text')).not.toBeNull();
  });

  it("draws in the group's ink and body whatever the button's own style and tone", () => {
    // The palette's rule is `.bl-button.bl-button-<style>.bl-tone-<tone>` (`paint.ts`, three classes): a segment's rule outranks it,
    // so a Button with no style of its own (solid, white ink) is not white on the group's glass.
    for (const selector of [
      ':root .bl-button-group:not(.bl-group-separated) > .bl-button.bl-button',
      ':root .bl-button-group:not(.bl-group-separated) > .bl-menu-trigger > .bl-button.bl-button',
    ]) {
      const rule = ruleFor(selector);
      expect(rule.get('--bl-btn-fg')).toBe('var(--foreground)');
      expect(rule.get('--bl-btn-bg')).toBe('transparent');
      expect(rule.get('--bl-btn-bd')).toBe('transparent');
    }
  });
});
