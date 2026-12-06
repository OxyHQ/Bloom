/** @jest-environment jsdom */
import { m$colorPreset, m$seed, Text, VStack } from '../index';
import { root } from '../reactive';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const scopeOf = (e: Element) => e.getAttribute('data-bloom-scope');

/** `#root > app (blue) > panel > screen host`, the screen's own view built in an owner the test ends. */
function shell(panelClass: string, screenColour: (view: HTMLElement) => HTMLElement) {
  const app = m$colorPreset(VStack(Text('shell')), 'blue') as HTMLElement;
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
    host.appendChild(screenColour(Text('screen') as HTMLElement));
  });
  return { app, own, panel, end: () => end() };
}

beforeEach(() => {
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

  it('is a seed as well as a preset', async () => {
    const { app, panel } = shell('bl-card-panel', (view) => m$seed(view, '#ff6a00') as HTMLElement);
    await settle();
    expect(scopeOf(panel)).toBe(scopeOf(app));
    expect(
      document.head.querySelector(`style[data-bloom-scope-style="${scopeOf(panel)}"]`)!.textContent,
    ).toContain('--primary:');
  });
});
