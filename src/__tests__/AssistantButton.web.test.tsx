/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
jest.mock('react-native', () => ({ ...jest.requireActual('react-native-web') }));
jest.mock('react-native-svg', () => {
  const Svg = () => null;
  return {
    ...jest.requireActual('../../__mocks__/react-native-svg'),
    __esModule: true,
    default: Svg,
    Svg,
  };
});
jest.mock('../hooks/use-prefers-reduced-motion', () => ({
  usePrefersReducedMotion: () => mockReduced,
}));
jest.mock('../screen/use-screen-visible', () => ({ useScreenVisible: () => mockVisible }));
import { AssistantButton } from '../page-header/AssistantButton.web';
import type { AssistantButtonProps } from '../page-header/assistant/types';
import { createHeaderActionsHost, HeaderActionsHostContext } from '../page-header/context';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let mockReduced = false;
let mockVisible = true;
const host = createHeaderActionsHost();
const press = jest.fn();
const ask = () => container.querySelector('[data-testid="ask"]') as HTMLButtonElement;
// A sibling can look correct in a browser but is behind the native lens.
const visibleText = () => ask().textContent;
const advance = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });
const render = (props: Partial<AssistantButtonProps> = {}) =>
  act(() => {
    root.render(
      <BloomThemeProvider fonts={false}>
        <HeaderActionsHostContext.Provider value={host}>
          <AssistantButton
            testID="ask"
            label="Ask Alia"
            shortLabel="Alia"
            onPress={press}
            suggestions={['An idea', 'Start here']}
            {...props}
          />
        </HeaderActionsHostContext.Provider>
      </BloomThemeProvider>,
    );
  });
function measure(id: string, width: number) {
  const node = container.querySelector(`[data-testid="ask-${id}"]`) as HTMLElement & {
    __reactLayoutHandler?: (event: unknown) => void;
  };
  expect(node.__reactLayoutHandler).toBeInstanceOf(Function);
  act(() =>
    node.__reactLayoutHandler?.({ nativeEvent: { layout: { width, height: 36, x: 0, y: 0 } } }),
  );
}
function mount(props: Partial<AssistantButtonProps> = {}) {
  render(props);
  [58, 28, 57, 98].forEach((width, index) => {
    measure(`measure-${index}`, width);
  });
}
beforeEach(() => {
  jest.useFakeTimers();
  mockReduced = false;
  mockVisible = true;
  host.setWidth(300);
  press.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  jest.useRealTimers();
});

it('softens only the scrolling phrase and removes both edge fades once it fits', () => {
  host.setWidth(84);
  mount();
  measure('measure-2', 190);
  const edge = () =>
    [...ask().querySelectorAll('span')].find((span) => span.style.maskImage?.includes('9%'));
  expect(edge()).toBeUndefined();
  advance(5500);
  advance(150);
  expect(edge()?.style.maskImage).toBe(
    'linear-gradient(to right,transparent,#000 9%,#000 91%,transparent)',
  );
  act(() => host.setWidth(240));
  expect(edge()).toBeUndefined();
  expect(visibleText()).toContain('An idea');
});

it('reads the two labels once, keeps one operable control, and only delegates a suggestion on activation', () => {
  mount();
  const button = ask();
  expect(button.getAttribute('aria-label')).toBe('Ask Alia');
  expect(visibleText()).toContain('Ask Alia');
  advance(5500);
  expect(visibleText()).toContain('Ask Alia');
  advance(150);
  expect(visibleText()).toContain('An idea');
  expect(press).not.toHaveBeenCalled();
  act(() => button.click());
  expect(press.mock.calls).toEqual([[0]]);
  advance(2300 + 7 * 35);
  advance(150);
  expect(visibleText()).toContain('Ask Alia');
  advance(5500);
  advance(150);
  expect(visibleText()).toContain('Start here');
  act(() => button.click());
  expect(press.mock.calls).toEqual([[0], [1]]);
  advance(2300 + 10 * 35);
  advance(150);
  advance(60_000);
  advance(150);
  expect(visibleText()).toContain('Ask Alia');
  expect(button).toBe(ask());
  act(() => button.focus());
  advance(5500);
  advance(150);
  expect(visibleText()).toContain('An idea');
  expect(document.activeElement).toBe(button);
});

it('cancels pending text on a draft, a background screen or reduced motion', () => {
  mount();
  advance(5500);
  render({ paused: true });
  advance(150);
  expect(visibleText()).toContain('Ask Alia');
  act(() => ask().click());
  expect(press.mock.calls).toEqual([[]]);
  render();
  advance(5500);
  advance(150);
  expect(visibleText()).toContain('An idea');
  mockVisible = false;
  render();
  expect(visibleText()).toContain('Ask Alia');
  mockReduced = true;
  mockVisible = true;
  render();
  advance(5500);
  advance(150);
  expect(visibleText()).toContain('Ask Alia');
  act(() => ask().click());
  expect(press.mock.calls).toEqual([[], []]);
});

it('reserves real width for adjacent commands, keeping the full accessible name', () => {
  const trailing = jest.fn((_room: number) => <button type="button" aria-label="Activity" />);
  mount({ trailing });
  measure('trailing', 44);
  act(() => host.setWidth(107));
  expect(visibleText()).toBe('Alia');
  expect(ask().getAttribute('aria-label')).toBe('Ask Alia');
  expect(trailing.mock.lastCall?.[0]).toBeLessThan(107);
  act(() => host.setWidth(430));
  expect(visibleText()).toBe('Ask Alia');
  expect(container.querySelectorAll('button')).toHaveLength(2);
});

it('replaces prompts with a private live line and drops it when its screen disappears', async () => {
  const activity: NonNullable<AssistantButtonProps['activity']> = {
    phraseId: 'v',
    speaker: 'user',
    text: 'You · A private line',
    label: 'Return to call',
    microphone: 'live',
  };
  mount();
  advance(5500);
  advance(150);
  await act(async () => {
    render({ activity });
    await import('../page-header/assistant/Voice');
  });
  expect(visibleText()).toContain(activity.text);
  expect(ask().getAttribute('aria-label')).toEqual(activity.label);
  expect(ask().getAttribute('aria-live')).toBeNull();
  act(() => ask().click());
  expect(press.mock.calls).toEqual([[]]);
  render({ activity: { ...activity, text: 'Changed', microphone: 'muted' } });
  expect(container.textContent).not.toContain(activity.text);
  mockVisible = false;
  render({ activity });
  expect(container.textContent).not.toContain(activity.text);
  expect(visibleText()).toBe('Ask Alia');
});

it('exposes the actual press target even when the compact launcher changes state', () => {
  let target: unknown;
  const ref: AssistantButtonProps['ref'] = (node) => {
    target = node;
  };
  render({ compact: true, ref });
  expect(target).toBe(ask());
  expect(container.querySelector('[data-testid="ask-measure-0"]')).toBeNull();
  advance(60_000);
  expect(visibleText()).toBe('');
  act(() => ask().click());
  expect(press.mock.calls).toEqual([[]]);
  render({ ref });
  expect(target).toBe(ask());
});
