/** @jest-environment jsdom */
import {
  $signal,
  $r,
  BottomBar,
  FAB,
  barTab,
  m$action,
  m$label,
  m$onPress,
  m$selection,
  m$style,
  Text,
} from '../index';

test('the selected destination supplies a single action; arrow keys switch tabs and only the current action fires', async () => {
  const [route, select] = $signal('home');
  const create = jest.fn();
  const mark = jest.fn();
  const bar = m$style(
    m$selection(
      BottomBar(
        barTab('Home', 'home', 'M0 0', 'M1 0'),
        barTab('Alerts', 'alerts', 'M0 1', 'M1 1'),
        barTab('Read', 'read', 'M0 2'),
      ),
      [route, select],
    ),
    'bare',
  );
  m$action(
    bar,
    $r(() => {
      if (route() === 'read') return null;
      const active = route() === 'alerts';
      return m$onPress(
        m$label(FAB(Text(active ? 'Mark read' : 'Create')), active ? 'Mark read' : 'Create'),
        active ? mark : create,
      );
    }),
  );
  document.body.appendChild(bar);
  const [home, alerts, read] = Array.from(bar.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const action = () => bar.querySelector<HTMLButtonElement>('.bl-bottom-action button');
  await Promise.resolve();
  expect(home?.getAttribute('aria-selected')).toBe('true');
  action()!.click();
  home?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await Promise.resolve();
  expect(bar.querySelector('[role="tab"]')).toBe(home);
  expect(document.activeElement).toBe(alerts);
  expect(action()?.getAttribute('aria-label')).toBe('Mark read');
  action()!.click();
  read?.click();
  await Promise.resolve();
  expect(action()).toBeNull();
  expect(create).toHaveBeenCalledTimes(1);
  expect(mark).toHaveBeenCalledTimes(1);
  bar.remove();
});

test('the glass bar labels each tab and folds as the page scrolls down, the action stepping aside; the bare bar never folds', () => {
  const glass = m$action(
    BottomBar(barTab('Home', 'home', 'M0 0'), barTab('Clips', 'clips', 'M0 1')),
    FAB(Text('+')),
  );
  const bare = m$style(BottomBar(barTab('Alia', 'alia', 'M0 0')), 'bare');
  document.body.append(glass, bare);
  expect([...glass.querySelectorAll('.bl-bottom-tab-label')].map((e) => e.textContent)).toEqual([
    'Home',
    'Clips',
  ]);
  expect(glass.querySelector('.bl-bottom-tabs')?.classList.contains('bl-material')).toBe(true);
  expect(bare.querySelector('.bl-bottom-tabs')?.classList.contains('bl-material')).toBe(false);
  const scroll = (y: number) => {
    Object.defineProperty(document.documentElement, 'scrollTop', { value: y, configurable: true });
    document.dispatchEvent(new Event('scroll'));
  };
  scroll(0);
  scroll(200);
  expect(glass.hasAttribute('data-minimized')).toBe(true);
  expect((glass.querySelector('.bl-bottom-action') as HTMLElement).inert).toBe(true);
  expect(bare.hasAttribute('data-minimized')).toBe(false);
  scroll(150);
  expect(glass.hasAttribute('data-minimized')).toBe(false);
  scroll(400);
  scroll(10);
  expect(glass.hasAttribute('data-minimized')).toBe(false);
  glass.remove();
  bare.remove();
});
