/** @jest-environment jsdom */
// `.overlay(view, alignment)`: a view over another, in one grid cell with it, placed at its alignment, taking no press of its own.

import { $r, $signal, m$frame, m$grow, m$onPress, m$overlay, mount, Text, VStack } from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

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

test('the overlay wraps the view with a layer after it, at the alignment it names', () => {
  const { host, dispose } = mounted(() => m$overlay(VStack(Text('Page')), Text('Notice'), 'top'));
  const outer = host.querySelector('.bl-overlaid')!;
  expect(outer).not.toBeNull();
  expect(outer.children).toHaveLength(2);
  expect(outer.children[0]!.textContent).toBe('Page');
  const layer = outer.children[1] as HTMLElement;
  expect(layer.classList.contains('bl-overlay')).toBe(true);
  expect(layer.dataset.align).toBe('top');
  expect(layer.textContent).toBe('Notice');
  dispose();
});

test('the alignment follows its value, and defaults to the centre', async () => {
  const [where, setWhere] = $signal('bottom-trailing');
  const { host, dispose } = mounted(() =>
    VStack(
      m$overlay(
        Text('a'),
        Text('b'),
        $r(() => where()),
      ),
      m$overlay(Text('c'), Text('d')),
    ),
  );
  const layers = host.querySelectorAll<HTMLElement>('.bl-overlay');
  expect(layers[0]!.dataset.align).toBe('bottom-trailing');
  expect(layers[1]!.dataset.align).toBe('center');
  setWhere('leading');
  await settle();
  expect(layers[0]!.dataset.align).toBe('leading');
  dispose();
});

test('a press on the view under the overlay still reaches it, and a growing view keeps growing', () => {
  let pressed = 0;
  const under = m$onPress(VStack(Text('Under')), () => {
    pressed += 1;
  });
  const { host, dispose } = mounted(() => m$overlay(m$grow(under), Text('Over'), 'top'));
  (host.querySelector('.bl-overlaid')!.firstElementChild as HTMLElement).click();
  expect(pressed).toBe(1);
  expect(host.querySelector('.bl-overlaid > [data-grows]')).not.toBeNull();
  dispose();
});

test('a view that fills the width or the height keeps filling it with its overlay: the cell takes its room', () => {
  const { host, dispose } = mounted(() =>
    VStack(
      m$overlay(m$frame(VStack(Text('Box')), { width: 'full', height: 164 }), Text('Ring')),
      m$overlay(m$frame(VStack(Text('Pane')), { height: 'full' }), Text('Edge')),
      m$overlay(VStack(Text('Hug')), Text('Badge')),
    ),
  );
  const [wide, tall, hug] = [...host.querySelectorAll<HTMLElement>('.bl-overlaid')];
  // The column stretches a wide child across it (`.bl-v > .bl-wide`) and gives a tall one its room (`.bl-v > .bl-tall`).
  expect(wide!.classList.contains('bl-wide')).toBe(true);
  expect(wide!.classList.contains('bl-tall')).toBe(false);
  expect(tall!.classList.contains('bl-tall')).toBe(true);
  expect(tall!.classList.contains('bl-wide')).toBe(false);
  expect(hug!.classList.contains('bl-wide') || hug!.classList.contains('bl-tall')).toBe(false);
  // The column around a full-width box is as wide as it is offered too.
  expect(wide!.parentElement!.classList.contains('bl-wide')).toBe(true);
  dispose();
});
