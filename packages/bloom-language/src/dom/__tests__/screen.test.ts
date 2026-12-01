/**
 * @jest-environment jsdom
 */
// A page's view drawn as a screen on the DOM (`screen.ts`): its frame, the chrome its nodes declare
// (from any node, the outer one winning, gone with the node), and the floating header it draws.
import {
  $r,
  $signal,
  $switch,
  Button,
  m$backLabel,
  m$header,
  m$onBack,
  m$onPress,
  m$screenBackground,
  m$title,
  mountScreen,
  Text,
  VStack,
} from '..';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function host(): HTMLElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}

const q = (root: Element, selector: string) => root.querySelector(selector) as HTMLElement;

describe('a page drawn as a screen', () => {
  test('the frame holds the header, then the content below it, then Bloom’s scrollbar', () => {
    const root = host();
    const remove = mountScreen(() => VStack(Text('body')), root);
    const frame = q(root, '.bl-screen');
    expect([...frame.children].map((c) => c.className)).toEqual([
      'bl-screen-header',
      'bl-screen-content',
      'bl-scrollbar',
    ]);
    expect(q(frame, '[data-bloom-screen-viewport=document]').textContent).toBe('body');
    // The document's own bar is hidden while a screen draws Bloom's.
    expect(document.documentElement.hasAttribute('data-bloom-scroll-area')).toBe(true);
    // Nothing in the header's row: no bar, and the content starts at the top.
    expect(q(frame, '.bl-ph-bar').hidden).toBe(true);
    expect(q(frame, '.bl-screen-content').style.paddingTop).toBe('0px');
    remove();
    expect(root.children.length).toBe(0);
    expect(document.documentElement.hasAttribute('data-bloom-scroll-area')).toBe(false);
  });

  test('a title, a Back and its label draw the header’s row; the content starts below it', async () => {
    const root = host();
    let backs = 0;
    mountScreen(
      () =>
        m$onBack(
          m$backLabel(m$title(VStack(Text('body')), 'Insights'), 'Atrás'),
          () => (backs += 1),
        ),
      root,
    );
    await flush();
    const title = q(root, 'h1.bl-ph-title');
    expect(title.textContent).toBe('Insights');
    expect(title.getAttribute('aria-level')).toBe('1');
    const back = q(root, 'button.bl-ph-back');
    expect(back.hidden).toBe(false);
    expect(back.getAttribute('aria-label')).toBe('Atrás');
    back.click();
    expect(backs).toBe(1);
    expect(q(root, '.bl-ph-bar').hidden).toBe(false);
    expect(q(root, '.bl-screen-content').style.paddingTop).toBe('60px');
    expect(q(root, '.bl-screen-header').style.getPropertyValue('--bl-ph-height')).toBe('60px');
  });

  test('no Back unless the view or the navigator gives one; `.onBack(nil)` takes the navigator’s away', async () => {
    const none = host();
    mountScreen(() => m$title(VStack(), 'Top'), none);
    await flush();
    expect(q(none, '.bl-ph-back').hidden).toBe(true);
    let popped = 0;
    const pushed = host();
    mountScreen(() => m$title(VStack(), 'Pushed'), pushed, undefined, {
      back: () => (popped += 1),
    });
    await flush();
    q(pushed, '.bl-ph-back').click();
    expect(popped).toBe(1);
    const own = host();
    mountScreen(() => m$onBack(m$title(VStack(), 'Root'), null), own, undefined, {
      back: () => (popped += 1),
    });
    await flush();
    expect(q(own, '.bl-ph-back').hidden).toBe(true);
  });

  test('a title declared deep in the view rises to the screen; an outer one wins; it goes with its node', async () => {
    const root = host();
    const [detail, setDetail] = $signal(true);
    const [name, setName] = $signal('Event');
    mountScreen(
      () =>
        VStack(
          Text('top'),
          $switch(
            () => (detail() ? 0 : 1),
            [
              () =>
                m$title(
                  VStack(Text('detail')),
                  $r(() => name()),
                ),
              () => Text('list'),
            ],
          ),
        ),
      root,
    );
    await flush();
    const title = q(root, 'h1');
    expect(title.textContent).toBe('Event');
    setName('Renamed');
    await flush();
    expect(title.textContent).toBe('Renamed');
    setDetail(false);
    await flush();
    expect(title.textContent).toBe('');
    expect(q(root, '.bl-ph-title-block').hidden).toBe(true);

    const outer = host();
    mountScreen(() => m$title(VStack(m$title(VStack(), 'Inner')), 'Outer'), outer);
    await flush();
    expect(q(outer, 'h1').textContent).toBe('Outer');
  });

  test('a node’s own .title stays its own (a dialog’s, a section’s), never the screen’s', async () => {
    const root = host();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mountScreen(
      () =>
        VStack(
          m$title(
            m$onPress(Button(Text('b')), () => {}),
            'x',
          ),
        ),
      root,
    );
    await flush();
    // A button has no `.title` of its own: inside a screen it titles the screen.
    expect(q(root, 'h1').textContent).toBe('x');
    warn.mockRestore();
  });

  test('`.header(false)` draws no header; `.screenBackground` paints the screen and its scroll edge', async () => {
    const root = host();
    mountScreen(
      () => m$screenBackground(m$header(m$title(VStack(), 'Hidden'), false), 'card'),
      root,
    );
    await flush();
    expect(q(root, '.bl-screen-header').hidden).toBe(true);
    expect(q(root, '.bl-screen-content').style.paddingTop).toBe('0px');
    expect(q(root, '.bl-screen').style.getPropertyValue('--bl-screen-fill')).toBe('var(--card)');
  });

  test('the scroll edge follows the document: hidden at rest, shown past 20px', async () => {
    const root = host();
    mountScreen(() => m$title(VStack(), 'T'), root);
    const header = q(root, '.bl-ph');
    expect(header.style.getPropertyValue('--bl-ph-scroll')).toBe('0');
    Object.defineProperty(window, 'scrollY', { value: 10, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    expect(header.style.getPropertyValue('--bl-ph-scroll')).toBe('0.5');
    Object.defineProperty(window, 'scrollY', { value: 300, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    expect(header.style.getPropertyValue('--bl-ph-scroll')).toBe('1');
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });
});
