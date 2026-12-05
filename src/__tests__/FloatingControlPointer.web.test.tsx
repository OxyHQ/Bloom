/** @jest-environment jsdom */
/**
 * A floating control's size follows the primary pointer (`(pointer: coarse)`, `useTouchInput`). Under a
 * finger it is Apple's 44, the glass being the tap target. Under a fine pointer (a desktop browser) it is
 * 36, the size of every other control on the page, and the pointer hits the control itself, as Apple's
 * pointer controls do: no invisible 44 box, which would reach past a floating top toolbar's edge and take
 * clicks meant for the page under it. Bloom 23.1 to 23.10 drew 44 on the desktop web as well: Mention's
 * floating profile top toolbar (Back, Ask Alia, Share) went from 36 under Bloom 22 to 44.
 *
 * In a page's content a group and a follow toggle with no material do not float: they keep their
 * scope's size, `md` by default, on either input.
 */
import type React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
jest.mock('react-native', () => ({
  ...jest.requireActual('react-native-web'),
  useWindowDimensions: () => ({ width: 1600, height: 900, scale: 1, fontScale: 1 }),
}));
// The top toolbar and the follow toggle draw the web Button, as a web build resolves it.
jest.mock('../button', () => jest.requireActual('../button/index.web'));
import { TopToolbar } from '../top-toolbar';
import { Button } from '../button/index.web';
import { FollowButton } from '../media-header/MediaActionBar';
import { RiShareLine } from '../icons/remix/RiShareLine';
import { RiSettings3Line } from '../icons/remix/RiSettings3Line';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
let coarse: boolean;
let media: MediaQueryList;
const originalMatchMedia = window.matchMedia;
beforeEach(() => {
  jest.useFakeTimers();
  coarse = false;
  media = new (class extends EventTarget {
    get matches() {
      return coarse;
    }
    media = '(pointer: coarse)';
    onchange: MediaQueryList['onchange'] = null;
    addListener() {}
    removeListener() {}
  })();
  window.matchMedia = () => media;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.matchMedia = originalMatchMedia;
  jest.useRealTimers();
});

function mount(children: React.ReactNode) {
  act(() => root.render(<BloomThemeProvider fonts={false}>{children}</BloomThemeProvider>));
  for (let i = 0; i < 5; i++) act(() => jest.advanceTimersByTime(100));
}
function pointer(value: boolean) {
  act(() => {
    coarse = value;
    media.dispatchEvent(new Event('change'));
  });
}
function control(label: string) {
  const labelled = host.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  const node =
    labelled?.closest<HTMLElement>('[data-bloom-button-visual-height]') ??
    labelled?.querySelector<HTMLElement>('[data-bloom-button-visual-height]');
  if (!node) throw new Error(`${label} missing`);
  return node;
}
/** What the control paints, and the box that takes the pointer. */
function geometry(label: string) {
  const node = control(label);
  return {
    visual: Number(node.dataset.bloomButtonVisualHeight),
    minHeight: node.style.minHeight,
    insetPaint: node.hasAttribute('data-bloom-button-touch-paint'),
  };
}

const topToolbar = (
  <TopToolbar
    testID="top-toolbar"
    title="Mention"
    onBack={() => {}}
    backLabel="Back"
    actions={
      <>
        <Button iconOnly leadingIcon={RiShareLine} accessibilityLabel="Share" />
        <Button.Group>
          <Button iconOnly leadingIcon={RiSettings3Line} accessibilityLabel="TopToolbar settings" />
        </Button.Group>
      </>
    }
  />
);

it('a floating top toolbar’s controls are 36 under a fine pointer, hit on the control itself', () => {
  mount(topToolbar);
  for (const label of ['Back', 'Share', 'TopToolbar settings']) {
    // No reserved box around the paint: the target is the 36 control, above WCAG 2.5.8's 24 floor.
    expect(geometry(label)).toEqual({ visual: 36, minHeight: '', insetPaint: false });
    expect(control(label).style.height).toBe('36px');
  }
});

it('a floating top toolbar’s controls are 44 under a finger, and follow a change of input', () => {
  mount(topToolbar);
  pointer(true);
  for (const label of ['Back', 'Share', 'TopToolbar settings']) {
    // The glass is the target: nothing to inset.
    expect(geometry(label)).toEqual({ visual: 44, minHeight: '44px', insetPaint: false });
  }
  pointer(false);
  expect(geometry('Back')).toEqual({ visual: 36, minHeight: '', insetPaint: false });
});

it('a page’s content group and follow toggle keep the content size on either input', () => {
  mount(
    <>
      <Button appearance="subtle" tone="neutral" accessibilityLabel="Edit profile">
        Edit profile
      </Button>
      <Button.Group>
        <Button iconOnly leadingIcon={RiSettings3Line} accessibilityLabel="Settings" />
      </Button.Group>
      <FollowButton
        following={false}
        onFollowChange={() => {}}
        size="md"
        accessibilityLabel="Follow"
      />
    </>,
  );
  for (const label of ['Edit profile', 'Settings', 'Follow']) {
    // A mouse: a 36 control with no reserved target, as Bloom 22 drew it.
    expect(geometry(label)).toEqual({ visual: 36, minHeight: '', insetPaint: false });
  }
  pointer(true);
  for (const label of ['Edit profile', 'Settings', 'Follow']) {
    // A finger: every control reserves 44 around the same 36 paint.
    expect(geometry(label)).toEqual({ visual: 36, minHeight: '44px', insetPaint: true });
  }
});
