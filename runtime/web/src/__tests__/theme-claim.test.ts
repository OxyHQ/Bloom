/** @jest-environment jsdom */
export {};
// A claim lives as long as the owner that builds its screen, and a test has no owner to end it: each test gets the runtime afresh, with no claim of another on the page.
let m$colorPreset: typeof import('../index').m$colorPreset;
let m$seed: typeof import('../index').m$seed;
let Label: typeof import('../index').Text;
let VStack: typeof import('../index').VStack;
let root: typeof import('../reactive').root;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const scopeOf = (e: Element) => e.getAttribute('data-bloom-scope');

/** `#root > app (blue) > panel > screen host`, the screen's own view built in an owner the test ends. */
function shell(panelClass: string, screenColour: (view: HTMLElement) => HTMLElement) {
  const app = m$colorPreset(VStack(Label('shell')), 'blue') as HTMLElement;
  const own = scopeOf(app)!;
  document.getElementById('root')!.appendChild(app);
  const panel = document.createElement('div');
  panel.className = panelClass;
  const host = document.createElement('div');
  host.className = 'bl-top-toolbar-screen';
  panel.appendChild(host);
  app.appendChild(panel);
  let end = () => {};
  root((dispose) => {
    end = dispose;
    host.appendChild(screenColour(Label('screen') as HTMLElement));
  });
  return { app, own, panel, end: () => end() };
}

beforeEach(() => {
  jest.resetModules();
  ({ m$colorPreset, m$seed, Text: Label, VStack } = require('../index'));
  ({ root } = require('../reactive'));
  document.head.innerHTML = '';
  document.body.innerHTML = '<div id="root"></div>';
  document.documentElement.removeAttribute('data-bloom-scope');
  document.documentElement.removeAttribute('style');
});

describe("a screen's colour", () => {
  it('is claimed by its panel and, outside a Deck, by the shell around it (the app root view and the page), and ends with the screen', async () => {
    const { app, own, panel, end } = shell(
      'bl-card-panel',
      (view) => m$colorPreset(view, 'rose') as HTMLElement,
    );
    await settle();
    const rose = scopeOf(panel)!;
    expect(rose).toMatch(/^scope-/);
    expect(rose).not.toBe(own);
    // The app root view owns `blue`: the claim is over it, or the sidebar and the bars would keep the app's colour.
    expect(scopeOf(app)).toBe(rose);
    expect(scopeOf(document.documentElement)).toBe(rose);
    end();
    await settle();
    expect(scopeOf(panel)).toBeNull();
    expect(scopeOf(app)).toBe(own);
    expect(scopeOf(document.documentElement)).toBe(own);
  });

  it('stays in its panel in a Deck: the shell keeps the app’s colour', async () => {
    const { app, panel, end } = shell(
      'bl-deck-panel',
      (view) => m$colorPreset(view, 'rose') as HTMLElement,
    );
    const own = scopeOf(app)!;
    await settle();
    expect(scopeOf(panel)).toMatch(/^scope-/);
    expect(scopeOf(panel)).not.toBe(own);
    expect(scopeOf(app)).toBe(own);
    expect(scopeOf(document.documentElement)).toBe(own);
    end();
    await settle();
    expect(scopeOf(panel)).toBeNull();
    expect(scopeOf(app)).toBe(own);
  });

  it('stays in its dialog: the dialog takes it, the page behind keeps the app’s colour', async () => {
    const { app, panel, end } = shell(
      'bl-dialog',
      (view) => m$colorPreset(view, 'rose') as HTMLElement,
    );
    const own = scopeOf(app)!;
    await settle();
    expect(scopeOf(panel)).toMatch(/^scope-/);
    expect(scopeOf(panel)).not.toBe(own);
    expect(scopeOf(app)).toBe(own);
    expect(scopeOf(document.documentElement)).toBe(own);
    end();
    await settle();
    expect(scopeOf(panel)).toBeNull();
  });

  it('is a seed as well as a preset', async () => {
    const { app, panel } = shell('bl-card-panel', (view) => m$seed(view, '#ff6a00') as HTMLElement);
    await settle();
    expect(scopeOf(panel)).toBe(scopeOf(app));
    expect(
      document.head.querySelector(`style[data-bloom-scope-style="${scopeOf(panel)}"]`)!.textContent,
    ).toContain('--primary:');
  });
});

describe("a screen's colour as the tree is now", () => {
  it('follows its stack when it moves to a Deck panel, and every view of a colour of its own around it takes it', async () => {
    const { app, own, panel } = shell(
      'bl-card-panel',
      (view) => m$colorPreset(view, 'rose') as HTMLElement,
    );
    // A view between the app and the panel that has a colour of its own.
    const middle = m$colorPreset(VStack(Label('middle')), 'teal') as HTMLElement;
    app.appendChild(middle);
    middle.appendChild(panel);
    await settle();
    const rose = scopeOf(panel)!;
    expect(scopeOf(middle)).toBe(rose);
    expect(scopeOf(app)).toBe(rose);
    // The stack goes into a Deck's panel: the shell lets go, the panel keeps it.
    const deck = document.createElement('div');
    deck.className = 'bl-deck-panel';
    app.appendChild(deck);
    deck.appendChild(panel.firstElementChild!);
    await settle();
    expect(scopeOf(deck)).toBe(rose);
    expect(scopeOf(app)).toBe(own);
    expect(scopeOf(document.documentElement)).toBe(own);
    expect(scopeOf(middle)).not.toBe(rose);
  });
});
