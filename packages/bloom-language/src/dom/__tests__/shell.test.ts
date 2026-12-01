/**
 * @jest-environment jsdom
 */
// A shell view on the DOM (`shell.ts`): its `AppLayout` and panels built from their modifiers, the
// page mounted as a screen of the panel that holds it, its footer the panel's, and what the page
// says of the shell (`.expandedPanel`) in the shell's rules.
import {
  AppLayout,
  HStack,
  m$expandedPanel,
  m$footer,
  m$gutter,
  m$hideBelow,
  m$onBack,
  m$panelAppearance,
  m$panelChrome,
  m$panelGap,
  m$panels,
  m$sticky,
  m$title,
  m$width,
  mountShell,
  type Node,
  Panel,
  Text,
  VStack,
} from '..';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function host(): HTMLElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}

/** Every rule of the document's constructed sheets (or its `<style>`s), as text. */
function rules(): string {
  const sheets = [...(document.adoptedStyleSheets ?? []), ...document.styleSheets];
  return sheets.flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join('\n');
}

let backs = 0;
const Shell = ({ content }: { content: Node }) =>
  m$panels(
    m$onBack(m$panelGap(m$gutter(AppLayout(content), 'sm'), 'none'), () => {
      backs += 1;
    }),
    m$footer(m$width(Panel('main'), 620), HStack(Text('Sign in'))),
    m$panelChrome(
      m$panelAppearance(
        m$hideBelow(m$sticky(m$width(Panel('context', Text('Right bar')), 350)), 990),
        'plain',
      ),
      'none',
    ),
  );

describe('a shell view', () => {
  test('the page is a screen of the main panel, the context panel beside it, the footer along its bottom', async () => {
    const root = host();
    const remove = mountShell(
      Shell,
      () => m$title(VStack(Text('Insights body')), 'Insights'),
      root,
    );
    await flush();
    const shell = root.querySelector('.bl-shell') as HTMLElement;
    expect(shell.getAttribute('data-bloom-layout')).toMatch(/^bl-shell-\d+$/);
    const panels = [...shell.querySelectorAll('.bl-shell-panel')];
    expect(panels.map((p) => p.getAttribute('data-bloom-panel-index'))).toEqual(['0', '1']);
    // The page, as a screen in the main panel: its header and its body; the footer after them.
    const screen = panels[0]!.querySelector('.bl-screen.bl-screen-in-panel') as HTMLElement;
    expect(screen.querySelector('.bl-ph-title')?.textContent).toBe('Insights');
    expect(screen.textContent).toContain('Insights body');
    expect(screen.querySelector('.bl-screen-footer')?.textContent).toBe('Sign in');
    // The main panel paints Bloom's baked material; the plain context panel paints none and draws no edge.
    expect(panels[0]!.querySelector('.bl-panel')?.classList.contains('bl-panel-solid')).toBe(true);
    expect(panels[1]!.querySelector('.bl-panel-solid')).toBeNull();
    expect(panels[1]!.querySelector('.bl-panel-border')).toBeNull();
    expect(panels[1]!.classList.contains('bl-shell-panel-sticky')).toBe(true);
    expect(panels[1]!.textContent).toBe('Right bar');
    // The shell owns the document's scrollbar; the page in its panel draws none.
    expect(shell.querySelectorAll('.bl-scrollbar')).toHaveLength(1);
    expect(screen.querySelector('.bl-scrollbar')).toBeNull();
    remove();
    expect(root.querySelector('.bl-shell')).toBeNull();
  });

  test('the rules hide the context column below 990 and centre the envelope of both panels', () => {
    const root = host();
    const remove = mountShell(Shell, () => VStack(Text('feed')), root);
    const css = rules();
    expect(css).toMatch(/min-width:\s*990px/);
    expect(css).toMatch(/--bl-envelope:\s*970px/);
    expect(css).toMatch(/--bl-frame:\s*8px/);
    expect(css).toMatch(/--bl-gap:\s*0px/);
    remove();
  });

  test('a page that names the main panel fills the row with it, and the context column goes', () => {
    const root = host();
    const remove = mountShell(Shell, () => m$expandedPanel(VStack(Text('insights')), 'main'), root);
    const css = rules();
    expect(css).toMatch(/data-bloom-panel-index="1"\]\s*\{\s*display:\s*none/);
    expect(css).toMatch(/flex:\s*1 1 100%/);
    remove();
  });

  test('Back is the shell’s when the page names none', () => {
    const root = host();
    backs = 0;
    const remove = mountShell(Shell, () => m$title(VStack(Text('x')), 'Trends'), root);
    (root.querySelector('.bl-ph-back') as HTMLButtonElement).click();
    expect(backs).toBe(1);
    remove();
  });
});
