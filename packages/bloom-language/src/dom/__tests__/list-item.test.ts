/**
 * @jest-environment jsdom
 */
// The DOM's ListItem against Bloom's (`list/ListItemBase.tsx`): its slots, its press target and
// what names it, its states, and its selected fill per surface depth (Bloom's own `mixColors`).
import { STYLESHEET } from '../styles.generated';
import {
  ListItem,
  Text,
  m$active,
  m$content,
  m$density,
  m$disabled,
  m$footnote,
  m$label,
  m$onPress,
  m$prefix,
  m$supporting,
  m$supportingLines,
  m$testID,
  m$trailing,
} from '../index';

const { mixColors }: { mixColors: (base: string, top: string, alpha: number) => string } =
  jest.requireActual('../../../../../src/styles/color-contrast');

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const row = (e: HTMLElement) => e.querySelector<HTMLElement>('.bl-list-row') as HTMLElement;
const body = (e: HTMLElement) => e.querySelector<HTMLElement>('.bl-list-body') as HTMLElement;

describe("ListItem: Bloom's ListItem on the DOM", () => {
  test('a titled row: its title in the text column, nothing pressable, no name', () => {
    const e = ListItem('Notifications');
    expect(e.className).toBe('bl-list');
    expect(row(e).dataset.interactive).toBe('false');
    expect(row(e).querySelector('button')).toBeNull();
    expect(e.querySelector('.bl-list-title')?.textContent).toBe('Notifications');
    expect(e.querySelector('.bl-list-text')?.hasAttribute('aria-hidden')).toBe(false);
  });

  test('its slots in order: the prefix, the text (title, supporting line), the trailing', () => {
    const e = m$trailing(m$prefix(m$supporting(ListItem('Ana'), '@ana'), Text('A')), Text('2h'));
    const columns = [...body(e).children].map((c) => c.className);
    expect(columns).toEqual(['bl-list-leading', 'bl-list-content', 'bl-list-trailing']);
    const supporting = e.querySelector<HTMLElement>('.bl-list-supporting');
    expect(supporting?.textContent).toBe('@ana');
    expect(supporting?.dataset.lines).toBe('1');
  });

  test('.supportingLines sets how many lines the supporting text takes', () => {
    const e = m$supportingLines(m$supporting(ListItem('Two'), 'long'), 2);
    expect(e.querySelector<HTMLElement>('.bl-list-supporting')?.dataset.lines).toBe('2');
  });

  test('.content takes the text column', () => {
    const e = m$content(m$supporting(ListItem('Oxy'), '@oxy'), Text('mine'));
    const column = e.querySelector('.bl-list-content') as HTMLElement;
    expect(column.querySelector('.bl-list-text')).toBeNull();
    expect(column.textContent).toBe('mine');
  });

  test('.onPress: a button over the row, named by the title (else .label), the text hidden', () => {
    let pressed = 0;
    const e = m$testID(
      m$onPress(ListItem('Ana'), () => {
        pressed += 1;
      }),
      'ana',
    );
    const link = row(e).querySelector('button') as HTMLButtonElement;
    expect(row(e).dataset.interactive).toBe('true');
    expect(link.getAttribute('aria-label')).toBe('Ana');
    expect(link.getAttribute('data-testid')).toBe('ana-link');
    expect(row(e).getAttribute('data-testid')).toBe('ana');
    expect(e.getAttribute('data-testid')).toBe('ana-swipe');
    expect(link.tabIndex).toBe(0);
    expect(e.querySelector('.bl-list-text')?.getAttribute('aria-hidden')).toBe('true');
    link.click();
    expect(pressed).toBe(1);
    m$label(e, 'Ana Pérez');
    expect(link.getAttribute('aria-label')).toBe('Ana Pérez');
  });

  test('a press on a disabled row does nothing; the row fades and its button leaves the tab order', async () => {
    let pressed = 0;
    const e = m$disabled(
      m$onPress(ListItem('Off'), () => {
        pressed += 1;
      }),
    );
    await flush();
    const link = row(e).querySelector('button') as HTMLButtonElement;
    expect(link.disabled).toBe(true);
    expect(link.getAttribute('aria-disabled')).toBe('true');
    expect(link.tabIndex).toBe(-1);
    expect(row(e).classList.contains('bl-list-disabled')).toBe(true);
    link.dispatchEvent(new MouseEvent('click'));
    expect(pressed).toBe(0);
  });

  test('a row named by .label without a press carries the name, not focusable', () => {
    const e = m$label(ListItem('Named'), 'A named row');
    const named = row(e).querySelector('.bl-list-named') as HTMLElement;
    expect(named.getAttribute('aria-label')).toBe('A named row');
    expect(named.hasAttribute('tabindex')).toBe(false);
    expect(e.querySelector('.bl-list-text')?.getAttribute('aria-hidden')).toBe('true');
  });

  test('.active shows the selected fill and marks its button current', async () => {
    const e = m$active(
      m$onPress(ListItem('Open'), () => {}),
      true,
    );
    await flush();
    expect(row(e).dataset.active).toBe('true');
    expect(row(e).querySelector('button')?.getAttribute('aria-current')).toBe('true');
  });

  test('compact density, and a footnote under the body', async () => {
    const e = m$footnote(m$density(ListItem('Compact'), 'compact'), Text('under'));
    await flush();
    expect(row(e).classList.contains('bl-list-compact')).toBe(true);
    expect(row(e).lastElementChild?.className).toBe('bl-list-footer');
  });

  test("the selected fill is Bloom's mix of the surface and the text, per depth and mode", () => {
    const { buildTheme } = jest.requireActual('../../../../../src/theme/build-theme');
    const page = (mode: 'light' | 'dark') => {
      const theme = buildTheme('oxy', mode);
      return mixColors(theme.colors.background, theme.colors.text, theme.isDark ? 0.09 : 0.06);
    };
    const rule = STYLESHEET.match(/\/\*needs:bl-list\*\/:root\{--bl-list-selected:([^}]*)\}/)?.[1];
    expect(rule).toBe(`light-dark(${page('light')},${page('dark')})`);
  });
});
