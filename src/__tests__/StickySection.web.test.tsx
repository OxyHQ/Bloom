/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

jest.mock('react-native', () => jest.requireActual('react-native-web'));

import { HeaderDockProvider } from '../layout/header-dock';
import { StickySection } from '../layout/StickySection';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('observes the docking strip and its content ancestors without re-observing the viewport', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  const observations: Set<Element>[] = [];
  class Observer {
    targets = new Set<Element>();
    constructor() {
      observations.push(this.targets);
    }
    observe(node: Element) {
      this.targets.add(node);
    }
    unobserve(node: Element) {
      this.targets.delete(node);
    }
    disconnect() {
      this.targets.clear();
    }
  }
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: Observer });
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    act(() => {
      root.render(
        <BloomThemeProvider>
          <HeaderDockProvider>
            <main>
              <StickySection testID="strip" />
            </main>
          </HeaderDockProvider>
        </BloomThemeProvider>,
      );
    });
    const strip = host.querySelector('[data-testid="strip"]');
    const tracked = observations.find(
      (targets) => strip && targets.has(strip) && targets.has(host),
    );
    expect(tracked).toBeDefined();
    expect(tracked).toContain(host.querySelector('main'));
    expect(tracked?.has(document.documentElement)).toBe(false);
    act(() => root.render(null));
    expect(tracked?.size).toBe(0);
  } finally {
    act(() => root.unmount());
    host.remove();
    if (original) Object.defineProperty(globalThis, 'ResizeObserver', original);
    else Reflect.deleteProperty(globalThis, 'ResizeObserver');
  }
});
