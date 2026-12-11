/** @jest-environment jsdom */
// A card's parts on the DOM: its header, body and footer (columns inset as the kit's card draws them, the footer a row of actions at
// the trailing end) and its title and description, whose words follow their value and take `.lines`.

import { mount } from '../core';
import { Card, CardBody, CardDescription, CardFooter, CardHeader, CardTitle } from '../display';
import { m$lines } from '../modifiers';
import { Button, Text } from '../nodes';
import { $r, $signal } from '../reactive';
import { STYLESHEET } from '../styles.generated';

test('the parts nest in the card in order, the words live, the lines capped', async () => {
  const [title, setTitle] = $signal('Keys');
  const host = document.body.appendChild(document.createElement('div'));
  const stop = mount(
    (() =>
      Card(
        CardHeader(
          m$lines(CardTitle($r(() => title())), 1),
          CardDescription("Your application's keys."),
        ),
        CardBody(Text('oxy_pk_…')),
        CardFooter(Button(Text('Rotate'))),
      )) as never,
    host,
  );
  const card = host.querySelector('.bl-card');
  expect([...(card?.children ?? [])].map((e) => e.className)).toEqual([
    'bl-card-header',
    'bl-card-body',
    'bl-card-footer',
  ]);
  const heading = host.querySelector<HTMLElement>('.bl-card-title');
  expect(heading?.textContent).toBe('Keys');
  expect(heading?.style.textOverflow).toBe('ellipsis');
  expect(host.querySelector('.bl-card-description')?.textContent).toBe("Your application's keys.");
  setTitle('Secrets');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(heading?.textContent).toBe('Secrets');
  stop();
  host.remove();
});

test('the stylesheet insets the parts and sets the title and description in the kit type', () => {
  expect(STYLESHEET).toContain('.bl-card-header{padding-top:16px}');
  expect(STYLESHEET).toContain(
    '.bl-card-footer{flex-direction:row;align-items:center;justify-content:flex-end;gap:8px;padding-bottom:16px}',
  );
  expect(STYLESHEET).toContain(
    '.bl-card-title{font-size:17px;line-height:22px;font-weight:600;color:var(--card-foreground)}',
  );
  expect(STYLESHEET).toContain(
    '.bl-card-description{font-size:14px;line-height:20px;color:var(--muted-foreground)}',
  );
});
