/**
 * Web variant of the Portal API.
 *
 * On native we keep the context-based portal group (the consumer mounts a
 * `<PortalProvider />` near the root and a `<PortalOutlet />` to render portaled
 * components inside the native view hierarchy). On web there's a stable
 * `document.body`, so we portal directly there via `react-dom`'s native
 * `createPortal` — no provider, no outlet, no setup. This matches how
 * mature web component libraries (Radix, Mantine, Tamagui) ship their
 * portals.
 *
 * The native and web APIs are kept identical: `PortalProvider` and
 * `PortalOutlet` are still exported on web — they just become harmless no-op
 * fragments so consumers that *do* mount them keep compiling.
 */
import { useScopePaint } from '../theme/color-scope/paint-vars';
import type React from 'react';
import { Fragment, memo, useContext, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Z_INDEX } from '../styles/z-index';
import { ThemeScopeContext } from '../theme/color-scope/context';
import { FullscreenAnchor } from './fullscreen';

/**
 * Render children into a stable container appended to `document.body`.
 *
 * The container is positioned `fixed` and stretched edge-to-edge so it
 * fills the viewport. This makes it a valid containing block for any
 * portaled descendant that uses `position: absolute` (e.g. RN's
 * `StyleSheet.absoluteFill`) — without it those children anchor to a
 * zero-area block at the end of `<body>` and render off-screen.
 *
 * `pointer-events: none` lets clicks fall through to the underlying app
 * while the portal is idle. Interactive descendants (backdrops, modal
 * panels, dropdowns, etc.) must opt back in with `pointer-events: auto`
 * (or RN's `pointerEvents="auto"` / `"box-only"`). Bloom's own overlay
 * components do this on the elements they actually want to receive
 * events.
 *
 * Lazy-creates the container on first mount so SSR (where `document` does
 * not exist) doesn't crash — the portal simply renders nothing on the
 * server and snaps in on hydration.
 */
function createPortalRoot(parent: Element, id?: string): HTMLElement {
  const root = parent.ownerDocument.createElement('div');
  if (id) root.id = id;
  root.style.position = 'fixed';
  root.style.top = '0';
  root.style.left = '0';
  root.style.right = '0';
  root.style.bottom = '0';
  // Idle portal must not intercept clicks on the underlying app.
  // Children opt back in to receive events via their own pointer-events.
  root.style.pointerEvents = 'none';
  // Above the document flow; individual portaled components can use
  // their own z-index for stacking among themselves.
  root.style.zIndex = String(Z_INDEX.portalRoot);
  parent.appendChild(root);
  return root;
}

function getPortalRoot(doc: Document): HTMLElement {
  const existing = doc.getElementById('bloom-portal-root');
  if (existing) return existing;
  return createPortalRoot(doc.body, 'bloom-portal-root');
}

export function Portal({
  children,
  container,
}: React.PropsWithChildren<{
  /** Web container for a panel-local portal. Native uses its nearest outlet. */ container?: HTMLElement;
}>) {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const anchor = useContext(FullscreenAnchor);
  const scope = useContext(ThemeScopeContext);
  const paint = useScopePaint(scope);
  useLayoutEffect(() => {
    if (container || typeof document === 'undefined') return;
    const host = anchor?.current as unknown as HTMLElement | undefined;
    if (!host) {
      setRoot(getPortalRoot(document));
      return;
    }
    // A top-layer fullscreen element covers even the document's highest portal.
    // Only its own menus get a private outlet. Do not reparent other overlays.
    const doc = host.ownerDocument;
    let outlet: HTMLElement | undefined;
    const place = () => {
      const surface = doc.fullscreenElement;
      if (surface?.contains(host)) {
        if (outlet?.parentNode !== surface) {
          outlet?.remove();
          outlet = createPortalRoot(surface);
        }
        setRoot(outlet);
      } else {
        setRoot(getPortalRoot(doc));
        outlet?.remove();
        outlet = undefined;
      }
    };
    place();
    doc.addEventListener('fullscreenchange', place);
    return () => {
      doc.removeEventListener('fullscreenchange', place);
      outlet?.remove();
    };
  }, [container, anchor]);
  const destination = container ?? root;
  if (!destination) return null;
  return createPortal(
    <div style={{ ...paint.vars, display: 'contents', pointerEvents: 'none' }}>
      {paint.sheet}
      {children}
    </div>,
    destination,
  );
}

// Native API parity — on web these are inert. `PortalProvider` mounts its
// children inline; `PortalOutlet` renders nothing. Consumers that mount them on
// web keep compiling without behaviour change.
export function PortalProvider(props: React.PropsWithChildren<object>) {
  return <Fragment>{props.children}</Fragment>;
}

export const PortalOutlet = memo(function PortalOutlet() {
  return null;
});
