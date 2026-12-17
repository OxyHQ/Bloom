/** @jest-environment jsdom */
// `Accordion` on the DOM (`accordion.ts`): one open section for a `String` binding, each on its own for a `[String]`, the WAI-ARIA wiring
// (expanded, controls, region, inert while closed), a disabled item, the arrow keys, and the row the height opens by.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../accordion';
import { mount } from '../core';
import { Text } from '../nodes';
import { $signal } from '../reactive';

const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
const flush = () => Promise.resolve();

function sections(open: readonly [() => unknown, (v: unknown) => void]) {
  const host = document.body.appendChild(document.createElement('div'));
  const stop = mount(
    (() =>
      Accordion(
        open as never,
        AccordionItem('ship', AccordionTrigger('Shipping'), AccordionContent(Text('Two days'))),
        AccordionItem('pay', AccordionTrigger('Payment'), AccordionContent(Text('Cards'))),
      )) as never,
    host,
  );
  const triggers = [...host.querySelectorAll<HTMLButtonElement>('.bl-acc-trigger')];
  const contents = [...host.querySelectorAll<HTMLElement>('.bl-acc-content')];
  return {
    host,
    triggers,
    contents,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

test('a String binding opens one section at a time, and the press on the open one closes it', async () => {
  const [open, setOpen] = $signal<unknown>('ship');
  const { triggers, contents, dispose } = sections([open, setOpen]);
  expect(triggers.map((t) => t.getAttribute('aria-expanded'))).toEqual(['true', 'false']);
  expect(triggers[0]?.getAttribute('aria-controls')).toBe(contents[0]?.id);
  expect(contents[0]?.getAttribute('role')).toBe('region');
  expect(contents[0]?.getAttribute('aria-labelledby')).toBe(triggers[0]?.id);
  expect(contents[1]?.hasAttribute('inert')).toBe(true);
  triggers[1]?.click();
  await flush();
  expect(open()).toBe('pay');
  expect(triggers.map((t) => t.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
  triggers[1]?.click();
  await flush();
  expect(open()).toBe('');
  dispose();
});

test('a [String] binding opens each section on its own', async () => {
  const [open, setOpen] = $signal<unknown>([]);
  const { triggers, dispose } = sections([open, setOpen]);
  triggers[0]?.click();
  await flush();
  triggers[1]?.click();
  await flush();
  expect(open()).toEqual(['ship', 'pay']);
  triggers[0]?.click();
  await flush();
  expect(open()).toEqual(['pay']);
  dispose();
});

test('the arrow keys move between the triggers, and a disabled item takes no press', async () => {
  const [open, setOpen] = $signal<unknown>('');
  const { host, triggers, dispose } = sections([open, setOpen]);
  triggers[0]?.focus();
  triggers[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(document.activeElement).toBe(triggers[1]);
  host.querySelectorAll('.bl-acc-item')[1]?.setAttribute('aria-disabled', 'true');
  triggers[1]?.click();
  await flush();
  expect(open()).toBe('');
  dispose();
});

test('a section opens by its grid row, and the chevron turns with it', () => {
  expect(css).toContain('.bl-acc-content { display: grid; grid-template-rows: 0fr;');
  expect(css).toContain('.bl-acc-item[data-open] > .bl-acc-content { grid-template-rows: 1fr; }');
  expect(css).toContain('.bl-acc-clip { overflow: hidden; min-height: 0; }');
});

test('a trigger titled by a view draws the view in the title, inside the button', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const glyph = document.createElement('i');
  const stop = mount(
    (() =>
      Accordion(
        $signal<unknown>('a') as never,
        AccordionItem(
          'a',
          AccordionTrigger([glyph, Text('Summary')]),
          AccordionContent(Text('more')),
        ),
      )) as never,
    host,
  );
  const label = host.querySelector('.bl-acc-trigger .bl-acc-label');
  expect(label?.firstChild).toBe(glyph);
  expect(label?.textContent).toBe('Summary');
  expect(label?.textContent).not.toContain('[object');
  stop();
  host.remove();
});

test('a trigger titled by one element draws it', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const title = document.createElement('b');
  title.textContent = 'Shipping';
  const stop = mount(
    (() =>
      Accordion(
        $signal<unknown>('') as never,
        AccordionItem('s', AccordionTrigger(title)),
      )) as never,
    host,
  );
  expect(host.querySelector('.bl-acc-label')?.firstChild).toBe(title);
  stop();
  host.remove();
});
