/** @jest-environment jsdom */
// Links come from what people write: a scheme that runs or reads something instead of naming a place opens nothing, on any opener.

import { mount, openURLAction, refusedLink } from '../index';
import { m$link } from '../modifiers';
import { Text, VStack } from '../nodes';

test('a refused scheme is told apart from a web, OS-handler, app or relative address', () => {
  for (const bad of [
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'data:text/html,x',
    'file:///etc/passwd',
    'intent://x#Intent;end',
    'vbscript:x',
  ]) {
    expect(refusedLink(bad)).toBe(true);
  }
  for (const good of [
    'https://oxy.so',
    'http://x.y',
    'mailto:a@b.c',
    'tel:+1',
    'sms:+1',
    'allo://share',
    '/p/1',
    '#top',
    null,
  ]) {
    expect(refusedLink(good)).toBe(false);
  }
});

test('openURLAction opens nothing for a refused scheme and says so', async () => {
  const open = jest.spyOn(window, 'open').mockImplementation(() => null);
  let told: boolean | undefined;
  openURLAction({ absoluteString: 'javascript:alert(1)' }, (accepted) => {
    told = accepted;
  });
  await Promise.resolve();
  expect(open).not.toHaveBeenCalled();
  expect(told).toBe(false);
  openURLAction({ absoluteString: 'https://oxy.so/' });
  expect(open).toHaveBeenCalledWith('https://oxy.so/', '_blank', 'noopener');
  open.mockRestore();
});

test('a view linked to a refused scheme carries no address', () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(
    (() =>
      VStack(
        m$link(Text('bad'), 'javascript:alert(1)'),
        m$link(Text('good'), 'https://oxy.so'),
      )) as never,
    host,
  );
  const anchors = [...host.querySelectorAll('a')];
  expect(anchors.map((a) => a.getAttribute('href'))).toEqual([null, 'https://oxy.so']);
  stop();
  host.remove();
});
