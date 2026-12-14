/** @jest-environment jsdom */
// `HTMLContent` on the DOM (`stdlib/Bloom/html-content.ts`): the sanitised tree is built node by node in a shadow root (a text that
// looks like markup stays text, nothing runs), its links open outside the page through the scheme allowlist, and a `#` link stays inside.

import { buildTree, htmlContentSurface, openableURL } from '../../../../stdlib/Bloom/html-content';

afterEach(() => {
  document.body.innerHTML = '';
  jest.restoreAllMocks();
});

function mount(tree: unknown[]): { host: HTMLElement; root: ShadowRoot } {
  const host = htmlContentSurface(JSON.stringify(tree), '', [], 'Email content') as HTMLElement;
  document.body.appendChild(host);
  if (!host.shadowRoot) throw new Error('no shadow root');
  return { host, root: host.shadowRoot };
}

describe('HTMLContent on the DOM', () => {
  test('the tree is built as nodes: text that looks like markup stays text', () => {
    const { host, root } = mount([['p', { class: 'x' }, ['<img src=x onerror=alert(1)>']], 'tail']);
    const body = root.querySelector('.bl-html-body');
    expect(body?.querySelector('p')?.getAttribute('class')).toBe('x');
    expect(body?.querySelector('img')).toBeNull();
    expect(body?.textContent).toBe('<img src=x onerror=alert(1)>tail');
    expect(host.getAttribute('role')).toBe('document');
    expect(host.getAttribute('aria-label')).toBe('Email content');
    // The document's nodes are in the shadow root, not the page.
    expect(document.querySelector('p')).toBeNull();
  });

  test("a stylesheet is the style element's text, scoped to the shadow root", () => {
    const { root } = mount([
      ['style', {}, ['p{color:red}']],
      ['p', {}, ['t']],
    ]);
    expect(root.querySelector('style')?.textContent).toBe('p{color:red}');
    expect(document.head.querySelector('style')).toBeNull();
  });

  test('a name the DOM refuses is its content', () => {
    const parent = document.createElement('div');
    buildTree(document, parent, [['bad name', {}, ['kept']]]);
    expect(parent.innerHTML).toBe('kept');
  });

  test('a link opens outside the page, only through the allowlist', () => {
    const open = jest.spyOn(window, 'open').mockImplementation(() => null);
    const { root } = mount([
      ['a', { href: 'https://ok.example/p' }, ['ok']],
      ['a', { href: 'javascript:alert(1)' }, ['bad']],
    ]);
    const [ok, bad] = Array.from(root.querySelectorAll('a'));
    const okClick = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    ok?.dispatchEvent(okClick);
    expect(okClick.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledWith('https://ok.example/p', '_blank', 'noopener,noreferrer');
    const badClick = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    bad?.dispatchEvent(badClick);
    expect(badClick.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
  });

  test('a # link scrolls to its element inside the document', () => {
    const { root } = mount([
      ['a', { href: '#end' }, ['jump']],
      ['p', { id: 'end' }, ['end']],
    ]);
    const end = root.getElementById('end') as HTMLElement;
    end.scrollIntoView = jest.fn();
    root
      .querySelector('a')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
    expect(end.scrollIntoView).toHaveBeenCalled();
  });

  test('only http(s), mailto and tel are openable', () => {
    expect(openableURL('https://a.example')).toBe('https://a.example/');
    expect(openableURL('mailto:a@b.example')).toBe('mailto:a@b.example');
    expect(openableURL('tel:+34600')).toBe('tel:+34600');
    expect(openableURL('javascript:alert(1)')).toBeNull();
    expect(openableURL('data:text/html,x')).toBeNull();
    expect(openableURL('/relative')).toBeNull();
  });
});
