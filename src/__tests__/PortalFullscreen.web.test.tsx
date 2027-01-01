/** @jest-environment jsdom */
import { act, type ComponentRef } from 'react';
import { createRoot } from 'react-dom/client';
import type { View } from 'react-native';
import { FullscreenAnchor } from '../portal/fullscreen';
import { Portal } from '../portal/Portal.web';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("keeps a fullscreen player's menus in its surface, leaving unrelated overlays and explicit outlets alone", () => {
  const mount = document.createElement('div');
  const stage = document.createElement('div');
  const explicit = document.createElement('div');
  const controls = document.createElement('div');
  const root = createRoot(mount);
  stage.appendChild(controls);
  document.body.append(mount, stage, explicit);
  const anchor = { current: controls as unknown as ComponentRef<typeof View> };
  function fullscreen(surface: Element | null) {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: surface });
    act(() => {
      document.dispatchEvent(new Event('fullscreenchange'));
    });
  }
  try {
    act(() =>
      root.render(
        <>
          <Portal>
            <span>Other</span>
          </Portal>
          <FullscreenAnchor.Provider value={anchor}>
            <Portal>
              <span>Speed</span>
            </Portal>
            <Portal container={explicit}>
              <span>Local</span>
            </Portal>
          </FullscreenAnchor.Provider>
        </>,
      ),
    );
    const outlet = document.getElementById('bloom-portal-root');
    expect(outlet?.textContent).toContain('Speed');
    const other = outlet?.firstChild;
    fullscreen(stage);
    expect(stage.textContent).toBe('Speed');
    expect(outlet?.textContent).toBe('Other');
    expect(outlet?.firstChild).toBe(other);
    expect(explicit.textContent).toBe('Local');
    fullscreen(null);
    expect(stage.childElementCount).toBe(1);
    expect(outlet?.textContent).toContain('Speed');
    fullscreen(explicit);
    expect(outlet?.textContent).toContain('Speed');
    fullscreen(stage);
    act(() => root.unmount());
    expect(stage.childElementCount).toBe(1);
    expect(outlet?.textContent).toBe('');
    expect(explicit.textContent).toBe('');
  } finally {
    Reflect.deleteProperty(document, 'fullscreenElement');
    mount.remove();
    stage.remove();
    explicit.remove();
  }
});
