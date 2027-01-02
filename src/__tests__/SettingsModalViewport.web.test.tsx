/** @jest-environment jsdom */
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';

let mockWidth = 390;
let mockTouch = false;
jest.mock('react-native', () => ({
  ...jest.requireActual('react-native-web'),
  useWindowDimensions: () => ({ width: mockWidth, height: 580, scale: 1, fontScale: 1 }),
}));
jest.mock('../styles/pointer', () => ({
  ...jest.requireActual('../styles/pointer'),
  useTouchInput: () => mockTouch,
}));

import type { DialogControlProps, DialogControlRefProps } from '../dialog/types';
import { pushFloatingEscape } from '../floating/escape-stack';
import { RiSettings6Line } from '../icons/remix/RiSettings6Line';
import { resetOverlayStack } from '../overlay/stack';
import { SettingsModal } from '../settings-modal/SettingsModal.web';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
const previousDir = document.documentElement.dir;

beforeEach(() => {
  resetOverlayStack();
  jest.useFakeTimers();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.documentElement.dir = previousDir;
  resetOverlayStack();
  jest.useRealTimers();
});

function fixture(width: number, touch: boolean, content?: React.ReactNode) {
  mockWidth = width;
  mockTouch = touch;
  const groups = [
    {
      label: 'Settings',
      items: ['profile', 'about'].map((page) => ({
        key: page,
        label: page,
        page,
        icon: RiSettings6Line,
      })),
    },
  ];
  act(() =>
    root.render(
      <BloomThemeProvider mode="light">
        <SettingsModal
          open
          testID="dialog"
          groups={groups}
          pages={{
            profile: { title: 'Profile', content: null },
            about: { title: 'About', content },
          }}
        />
      </BloomThemeProvider>,
    ),
  );
  settle();
}

function settle() {
  for (let i = 0; i < 3; i++) act(() => jest.advanceTimersByTime(100));
}
function element(id: string) {
  const node = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  if (!node) throw new Error(`Missing ${id}`);
  return node;
}
function choose(id: string) {
  act(() => {
    const node = element(id);
    node.focus();
    node.click();
  });
  settle();
}

it.each([
  [740, false, 740, 580, null],
  [768, false, 728, 522, 220],
  [940, false, 871, 522, 220],
  [940, true, 940, 580, null],
  [1024, true, 871, 522, 274],
] as const)(
  'fits a %d px browser with touch=%s',
  (width, touch, panelWidth, panelHeight, railWidth) => {
    fixture(width, touch);
    const panel = element('dialog');
    expect(panel.style.width).toBe(`${panelWidth}px`);
    expect(panel.style.height).toBe(`${panelHeight}px`);
    if (railWidth) {
      expect(element('dialog-rail').style.width).toBe(`${railWidth}px`);
      expect(element('dialog-nav-profile').getAttribute('aria-current')).toBe('page');
    } else {
      expect(element('dialog-header-title').textContent).toBe('Settings');
      expect(element('dialog-nav-profile').hasAttribute('aria-current')).toBe(false);
    }
  },
);

it('hands focus to Back and then back to the row that opened the compact page', () => {
  fixture(390, true);
  choose('dialog-nav-about');
  expect(document.activeElement).toBe(element('dialog-header-back'));
  choose('dialog-header-back');
  expect(document.activeElement).toBe(element('dialog-nav-about'));
});

it('keeps the keyboard in the dialog when the rail replaces a compact pane', () => {
  fixture(390, true);
  choose('dialog-nav-about');
  fixture(1080, true);
  expect(document.activeElement).toBe(element('dialog-nav-about'));
  fixture(390, true);
  expect(document.activeElement).toBe(element('dialog-header-back'));

  choose('dialog-header-back');
  fixture(1080, true);
  expect(document.activeElement).toBe(element('dialog-nav-about'));
  fixture(390, true);
  expect(document.activeElement).toBe(element('dialog-nav-about'));
});

it('leaves a page’s own initial focus alone', () => {
  const editor = <input ref={(field) => field?.focus()} data-testid="editor" />;
  fixture(390, true, editor);
  choose('dialog-nav-about');
  expect(document.activeElement).toBe(element('editor'));
  fixture(1080, true, editor);
  expect(document.activeElement).toBe(element('editor'));
});

it('lets a floating surface claim focus during a layout change', () => {
  fixture(390, true);
  choose('dialog-nav-about');
  const release = pushFloatingEscape(jest.fn());
  try {
    fixture(1080, true);
    expect(document.activeElement).toBe(document.body);
  } finally {
    release();
  }
});

it('mirrors the row chevrons and logical rail insets on an RTL page', () => {
  document.documentElement.dir = 'rtl';
  fixture(390, true);
  expect(element('dialog').getAttribute('dir')).toBe('rtl');
  const arrow = element('dialog-nav-profile').lastElementChild;
  expect(arrow).toBeTruthy();
  expect(getComputedStyle(arrow as Element).transform).toContain('scaleX(-1)');
  // The spare space belongs to the arrow, leaving a Latin label at its icon.
  expect(getComputedStyle(arrow as Element).marginRight).toBe('auto');
});

it('commits the removal before handing off the modal, and cancels a superseded handoff', () => {
  const ref = createRef<DialogControlRefProps>();
  const control: DialogControlProps = {
    id: 'settings',
    ref,
    open: () => ref.current?.open(),
    close: (done) => ref.current?.close(done),
  };
  const dismissals: Array<Element | null> = [];
  const observe = () => {
    dismissals.push(document.querySelector('[role="dialog"]'));
  };
  const stale = jest.fn();
  act(() =>
    root.render(
      <BloomThemeProvider mode="light">
        <SettingsModal control={control} onClose={observe} groups={[]} pages={{}} testID="dialog" />
      </BloomThemeProvider>,
    ),
  );
  act(() => control.open());
  settle();
  act(() => control.close(stale));
  act(() => control.open());
  settle();
  expect(element('dialog')).toBeTruthy();
  expect(dismissals).toEqual([]);
  act(() => control.close(observe));
  act(() => jest.advanceTimersByTime(500));
  expect(dismissals).toEqual([null, null]);
  expect(stale).not.toHaveBeenCalled();
});
