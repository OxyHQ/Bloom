/** @jest-environment jsdom */
import { TextEncoder } from 'node:util';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

let mockWidth = 0;
const mockListeners = new Set<() => void>();
const mockLoad = jest.fn();
jest.mock('react-native', () => {
  const web = jest.requireActual('react-native-web');
  const get = () => ({ width: mockWidth, height: 900, scale: 1, fontScale: 1 });
  const Dimensions = {
    get,
    addEventListener: (_event: string, listener: () => void) => {
      mockListeners.add(listener);
      return { remove: () => mockListeners.delete(listener) };
    },
  };
  return { ...web, useWindowDimensions: get, Dimensions };
});
jest.mock('react-native-reanimated', () => {
  const base = jest.requireActual('../../__mocks__/react-native-reanimated');
  const { View } = jest.requireActual('react-native-web');
  return { ...base, __esModule: true, default: { ...base.default, View } };
});
jest.mock('expo-blur', () => ({ BlurView: jest.requireActual('react-native-web').View }));
// Stand in for the header glyphs. The code itself is real SVG.
jest.mock('react-native-svg', () => {
  const Svg = () => null;
  return {
    ...jest.requireActual('../../__mocks__/react-native-svg'),
    __esModule: true,
    default: Svg,
    Svg,
  };
});
jest.mock('../bottom-sheet', () => jest.requireActual('../bottom-sheet/index.web'));
jest.mock('qrcode', () => {
  mockLoad();
  return jest.requireActual('qrcode');
});

import { GetTheAppQR, getTheAppRoom, useGetTheAppRoom } from '../get-the-app/index.web';
import { dotsPath } from '../get-the-app/QRCodeView.web';
import { getTheAppSize } from '../get-the-app/sizes';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { resetOverlayStack } from '../overlay/stack';

// jsdom omits the browser TextEncoder used by the real QR encoder.
Object.assign(globalThis, { TextEncoder });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
const link = 'https://example.org/app';
const title = 'Get the app';
const label = 'Scan to download';
const trigger = () => document.querySelector<HTMLElement>('[data-testid="get-the-app-qr"]');
const dialog = () => document.querySelector<HTMLElement>('[data-testid="get-the-app-dialog"]');

beforeEach(() => {
  mockWidth = 640;
  jest.useFakeTimers();
  resetOverlayStack();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  resetOverlayStack();
  jest.useRealTimers();
});

function Corner({ wideOnly, url }: { wideOnly: boolean; url: string }) {
  const room = useGetTheAppRoom(wideOnly);
  return (
    <div data-room={room}>
      <GetTheAppQR link={url} label={label} title={title} wideOnly={wideOnly} />
    </div>
  );
}

async function mount(wideOnly = false, url = link, dark = false) {
  await act(async () => {
    root.render(
      <BloomThemeProvider mode={dark ? 'dark' : 'light'} colorPreset="teal">
        <Corner wideOnly={wideOnly} url={url} />
      </BloomThemeProvider>,
    );
  });
}

async function resize(width: number) {
  await act(async () => {
    mockWidth = width;
    for (const listener of mockListeners) listener();
  });
}

function settle() {
  for (let frame = 0; frame < 8; frame++) act(() => jest.advanceTimersByTime(100));
}

it('loads the encoder only for a visible corner and follows the same threshold for the reserve', async () => {
  await mount(true);
  await resize(1023);
  expect(mockLoad).not.toHaveBeenCalled();
  expect(trigger()).toBeNull();
  expect(container.firstElementChild?.getAttribute('data-room')).toBe('0');
  await resize(1024);
  expect(mockLoad).toHaveBeenCalledTimes(1);
  expect(trigger()?.querySelector('svg')?.getAttribute('width')).toBe('106');
  expect(container.firstElementChild?.getAttribute('data-room')).toBe('182');
  await resize(1200);
  expect(trigger()?.querySelector('svg')?.getAttribute('width')).toBe('141');
  expect(container.firstElementChild?.getAttribute('data-room')).toBe('225');
  await resize(767);
  expect(trigger()).toBeNull();
  expect(container.firstElementChild?.getAttribute('data-room')).toBe('0');
});

it.each([
  [768, 120, 86, 24, 162],
  [955, 120, 86, 24, 162],
  [956, 140, 106, 24, 182],
  [1099, 140, 106, 24, 182],
  [1100, 157, 123, 32, 207],
  [1199, 157, 123, 32, 207],
  [1200, 174, 141, 32, 225],
  [2048, 174, 141, 32, 225],
])(
  'matches the card, code, edge inset and exact room at %i px',
  (width, card, code, edge, room) => {
    expect(getTheAppSize(width)).toEqual({ card, code, edge });
    expect(getTheAppRoom(width)).toBe(room);
    expect(getTheAppRoom(width, true)).toBe(width >= 1024 ? room : 0);
  },
);

it('gives a localized label two lines inside the same corner reservation', async () => {
  mockWidth = 1024;
  const translation = 'Escanea para obtener la app';
  await act(async () => {
    root.render(
      <BloomThemeProvider fonts={false}>
        <GetTheAppQR link={link} label={translation} title={title} />
      </BloomThemeProvider>,
    );
  });
  const text = Array.from(trigger()?.querySelectorAll('div') ?? []).find(
    (node) => node.textContent === translation && node.childElementCount === 0,
  );
  expect(text?.style.webkitLineClamp).toBe('2');
  expect(trigger()?.querySelector('svg')?.getAttribute('width')).toBe('106');
  expect(getTheAppRoom(mockWidth, true)).toBe(182);
});

it('opens a named Bloom dialog and returns focus on Escape', async () => {
  mockWidth = 768;
  await mount();
  const opener = trigger();
  expect(opener?.getAttribute('role')).toBe('button');
  expect(opener?.getAttribute('aria-label')).toBe(title);
  expect(opener?.getAttribute('aria-haspopup')).toBe('dialog');
  expect(opener?.textContent).toContain(label);
  const icon = opener?.querySelector('svg');
  expect(icon?.getAttribute('aria-hidden')).toBe('true');
  // Unpositioned SVGs paint below the card's material and become illegible.
  expect(icon?.style.position).toBe('relative');
  expect(icon?.getAttribute('width')).toBe('86');
  act(() => opener?.focus());
  act(() => opener?.click());
  settle();
  expect(dialog()?.getAttribute('role')).toBe('dialog');
  expect(dialog()?.getAttribute('aria-label')).toBe(title);
  expect(dialog()?.querySelector('svg[width="244"]')).not.toBeNull();
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  });
  settle();
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(opener);
});

it('uses a fresh code for each link and leaves no stale action for an invalid replacement', async () => {
  mockWidth = 1200;
  await mount();
  const path = () => trigger()?.querySelector('path')?.getAttribute('d');
  const first = path();
  expect(first).toContain('a.45 .45');
  await mount(false, 'https://example.org/other', true);
  expect(path()).not.toBe(first);
  await mount(false, 'x'.repeat(5000));
  expect(trigger()).toBeNull();
  await mount(false, '   ');
  expect(trigger()).toBeNull();
});

it('draws three concentric finders and one dot per set module outside them', () => {
  const get = jest.fn((row: number, col: number) => Number(row === 10 && col === 8));
  const path = dotsPath({ size: 21, get }, 86);
  expect(get).toHaveBeenCalledTimes(21 * 21 - 3 * 7 * 7);
  expect(path.match(/M/g)).toHaveLength(10);
  expect(path).toContain('M9.05 11.5a.45 .45');
});

it('keeps one title, a close button and an actual link next to a command below the code', async () => {
  mockWidth = 1280;
  const copy = jest.fn();
  const draw = async (busy: boolean) => {
    await act(async () =>
      root.render(
        <BloomThemeProvider fonts={false}>
          <GetTheAppQR
            link={link}
            label={label}
            title={title}
            actions={[
              {
                id: 'store',
                label: 'Download',
                href: 'https://example.org/store',
                target: '_blank',
              },
              { id: 'copy', label: 'Copy link', onPress: copy, loading: busy },
            ]}
          />
        </BloomThemeProvider>,
      ),
    );
  };
  await draw(false);
  expect(document.querySelector('a[href="https://example.org/store"]')).toBeNull();
  act(() => trigger()?.focus());
  act(() => trigger()?.click());
  settle();
  const panel = dialog();
  const code = panel?.querySelector('svg[width="244"]');
  expect(panel?.textContent?.split(title)).toHaveLength(2);
  const store = panel?.querySelector('a[href="https://example.org/store"]');
  expect(store?.textContent).toBe('Download');
  expect(store?.getAttribute('target')).toBe('_blank');
  expect(store?.getAttribute('rel')).toBe('noopener noreferrer');
  expect(store && code?.compareDocumentPosition(store)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  const button = () =>
    dialog()?.querySelector<HTMLButtonElement>('[data-testid="get-the-app-action-copy"]');
  act(() => button()?.click());
  expect(copy).toHaveBeenCalledTimes(1);
  expect(dialog()).toBe(panel);
  await draw(true);
  act(() => button()?.click());
  expect(copy).toHaveBeenCalledTimes(1);
  const close = dialog()?.querySelector<HTMLElement>('button[aria-label="Close"]:enabled');
  expect(close).toBeTruthy();
  act(() => close?.click());
  settle();
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(trigger());
});

it.each([false, true])(
  'uses the same theme ink and transparent QR at both sizes (dark=%s)',
  async (dark) => {
    mockWidth = 1200;
    await mount(false, link, dark);
    act(() => trigger()?.click());
    settle();
    const matrix = jest.requireActual('qrcode').create(link, { errorCorrectionLevel: 'M' }).modules;
    const ink = trigger()?.querySelector('svg path')?.getAttribute('fill');
    expect(ink).toBeTruthy();
    for (const svg of [
      trigger()?.querySelector('svg'),
      dialog()?.querySelector('svg[width="244"]'),
    ]) {
      expect(svg?.getAttribute('viewBox')).toBe(`0 0 ${matrix.size + 2} ${matrix.size + 2}`);
      expect(svg?.querySelector('rect')).toBeNull();
      expect(svg?.querySelector('path')?.getAttribute('fill')).toBe(ink);
    }
    expect(dialog()?.querySelector('[data-testid^="get-the-app-action"]')).toBeNull();
  },
);
