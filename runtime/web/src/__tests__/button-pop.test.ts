/** @jest-environment jsdom */
// `Button(…).popOnActivate()` on the DOM: a toggle's glyph pops (`.bl-button-pop`) when a press turns it on (a story's heart, a reply's
// thumb), as an engagement action's does; never when its state arrives on (a liked story as it first renders, a refetch), nor on a
// button that does not ask for it; turned off (an unlike, or a like the server refused and the write rolled back) it is at rest.

import { $r, $signal, Button, Icon, m$onPress, m$popOnActivate, m$selected, mount } from '../index';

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

const settle = async () => {
  for (let i = 0; i < 4; i += 1) await Promise.resolve();
};

function heart(on: () => boolean, press: () => void, pops = true): () => unknown {
  return () => {
    const button = m$onPress(
      m$selected(
        Button(Icon('M0 0')),
        $r(() => on()),
      ),
      press,
    );
    return pops ? m$popOnActivate(button) : button;
  };
}

describe('Button popOnActivate', () => {
  it('pops when a press turns it on', async () => {
    const [liked, setLiked] = $signal(false);
    const { host, dispose } = mounted(heart(liked, () => setLiked(true)));
    const b = host.querySelector('.bl-button') as HTMLElement;
    expect(b.classList.contains('bl-button-pop')).toBe(false);
    b.click();
    await settle();
    expect(b.getAttribute('aria-pressed')).toBe('true');
    expect(b.classList.contains('bl-button-pop')).toBe(true);
    dispose();
  });

  it('does not pop as it first renders on, nor when its state arrives on with no press', async () => {
    const [first] = $signal(true);
    const drawn = mounted(heart(first, () => {}));
    await settle();
    expect(
      (drawn.host.querySelector('.bl-button') as HTMLElement).classList.contains('bl-button-pop'),
    ).toBe(false);
    drawn.dispose();
    const [arrived, setArrived] = $signal(false);
    const later = mounted(heart(arrived, () => {}));
    setArrived(true);
    await settle();
    const b = later.host.querySelector('.bl-button') as HTMLElement;
    expect(b.getAttribute('aria-pressed')).toBe('true');
    expect(b.classList.contains('bl-button-pop')).toBe(false);
    later.dispose();
  });

  it('does not pop a toggle that does not ask for it', async () => {
    const [on, setOn] = $signal(false);
    const { host, dispose } = mounted(heart(on, () => setOn(true), false));
    const b = host.querySelector('.bl-button') as HTMLElement;
    b.click();
    await settle();
    expect(b.getAttribute('aria-pressed')).toBe('true');
    expect(b.classList.contains('bl-button-pop')).toBe(false);
    dispose();
  });

  it('is at rest once a like the server refused rolls back', async () => {
    const [liked, setLiked] = $signal(false);
    const { host, dispose } = mounted(heart(liked, () => setLiked(true)));
    const b = host.querySelector('.bl-button') as HTMLElement;
    b.click();
    await settle();
    expect(b.classList.contains('bl-button-pop')).toBe(true);
    // The write's rollback (a `Mutation` whose request threw): the state back as it was.
    setLiked(false);
    await settle();
    expect(b.getAttribute('aria-pressed')).toBe('false');
    expect(b.classList.contains('bl-button-pop')).toBe(false);
    dispose();
  });
});
