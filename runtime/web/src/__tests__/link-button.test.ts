/** @jest-environment jsdom */
// A button that is a link (`Button(…).link(href)`, built as `LinkButton`) and `.linkTone(…)`: the button drawn on a real
// `<a href>`, and a plain button drawn as Bloom's link action (the kit's `Button href`, `linkTone`).

import {
  $r,
  $signal,
  Button,
  Icon,
  LinkButton,
  m$disabled,
  m$link,
  m$linkTone,
  m$onPress,
  m$style,
  m$tint,
  mount,
  Text,
} from '../index';
import { STYLESHEET } from '../styles.generated';

let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.querySelector('.bl-button') as HTMLElement;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Clicks `target`; says whether its default (the opening) was prevented. The document's own listener stops jsdom, which
 * has no browser to follow a link. */
function click(target: Element, init: MouseEventInit = {}): boolean {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  let reached = false;
  let seen = false;
  const after = (e: Event) => {
    reached = true;
    seen = e.defaultPrevented;
    e.preventDefault();
  };
  document.addEventListener('click', after);
  target.dispatchEvent(event);
  document.removeEventListener('click', after);
  return reached ? seen : event.defaultPrevented;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

describe('LinkButton', () => {
  it('is the button on an anchor with the address, in a tab of its own for an address with a scheme', () => {
    const e = draw(() =>
      m$link(m$style(LinkButton(Icon('link'), Text('oxy.so')), 'plain'), 'https://oxy.so'),
    );
    expect(e.tagName).toBe('A');
    expect(e.getAttribute('href')).toBe('https://oxy.so');
    expect(e.getAttribute('target')).toBe('_blank');
    expect(e.getAttribute('rel')).toBe('noopener noreferrer');
    expect(e.hasAttribute('type')).toBe(false);
    // Nothing wraps it: the anchor holds no button.
    expect(host.querySelector('a.bl-link')).toBeNull();
    expect(e.querySelector('button')).toBeNull();
    // A plain button that is a link is Bloom's link action.
    expect(e.classList.contains('bl-button-link')).toBe(true);
  });

  it('is a button to the keyboard and assistive technology while it has no address', async () => {
    const [href, setHref] = $signal<string | undefined>(undefined);
    const e = draw(() =>
      m$link(
        LinkButton(Text('Site')),
        $r(() => href()),
      ),
    );
    expect(e.hasAttribute('href')).toBe(false);
    expect(e.getAttribute('role')).toBe('button');
    expect(e.tabIndex).toBe(0);
    setHref('/settings');
    await settle();
    expect(e.getAttribute('href')).toBe('/settings');
    expect(e.hasAttribute('role')).toBe(false);
    expect(e.hasAttribute('target')).toBe(false);
  });

  it('runs its press in place of the opening on a plain click, and leaves a modified click to the browser', () => {
    let pressed = 0;
    const e = draw(() =>
      m$link(
        m$onPress(LinkButton(Text('Edit')), () => pressed++),
        '/edit',
      ),
    );
    expect(click(e)).toBe(true);
    expect(pressed).toBe(1);
    expect(click(e, { metaKey: true })).toBe(false);
    expect(pressed).toBe(1);
  });

  it('opens nothing and presses nothing while disabled', () => {
    let pressed = 0;
    const e = draw(() =>
      m$disabled(
        m$link(
          m$onPress(LinkButton(Text('Edit')), () => pressed++),
          'https://oxy.so',
        ),
        true,
      ),
    );
    expect(e.getAttribute('aria-disabled')).toBe('true');
    expect(click(e)).toBe(true);
    expect(pressed).toBe(0);
  });
});

describe('.linkTone', () => {
  it('draws a plain button as a link in the tone’s ink, and a tint keeps its own', async () => {
    const [tone, setTone] = $signal('primary');
    const e = draw(() =>
      m$linkTone(
        m$style(Button(Text('Website')), 'plain'),
        $r(() => tone()),
      ),
    );
    expect(e.tagName).toBe('BUTTON');
    expect(e.classList.contains('bl-button-link')).toBe(true);
    expect(e.classList.contains('bl-link-tone-primary')).toBe(true);
    setTone('text');
    await settle();
    expect(e.classList.contains('bl-link-tone-primary')).toBe(false);
    expect(e.classList.contains('bl-link-tone-text')).toBe(true);
    dispose?.();
    host.remove();
    const tinted = draw(() =>
      m$tint(m$linkTone(m$style(Button(Text('Website')), 'plain'), 'secondary'), 'danger'),
    );
    expect(tinted.classList.contains('bl-button-link')).toBe(true);
    expect(tinted.classList.contains('bl-link-tone-secondary')).toBe(false);
  });

  it('is no link on a style that is not plain', () => {
    const e = draw(() => m$linkTone(m$style(Button(Text('Website')), 'subtle'), 'primary'));
    expect(e.classList.contains('bl-button-link')).toBe(false);
  });

  it('has a part with no container, a 4 gap and corner, no fill under a press, and the underline under a pointer', () => {
    const part = STYLESHEET.split('/*needs:bl-button-link*/')[1]!.split('/*end*/')[0]!;
    expect(part).toContain('height:auto');
    expect(part).toContain('padding-inline:0');
    expect(part).toContain('gap:4px');
    expect(part).toContain('border-radius:4px');
    expect(part).toContain('--bl-btn-h: transparent');
    expect(part).toContain('text-underline-offset:3px');
    expect(part).toContain('text-decoration:underline');
    expect(part).toContain('.bl-link-tone-primary{--bl-btn-fg: var(--primary)}');
    expect(part).toContain('.bl-link-tone-secondary{--bl-btn-fg: var(--muted-foreground)}');
  });
});
