// The DOM sheet presentation reuses the dialog layer for focus, Escape, scroll lock and backdrop.
import { installSheetDrag } from './sheet-drag';
import { bind, type Child, el, insert, mount, type Node } from './core';
import { sheetGlassMotion, type GlassIdentity } from './glass-presentation';
import { $provide, environmentValues, ownCall } from './environment';
import { color } from './modifiers';
import { type BloomElement, dialogSurface } from './nodes';
import { $r, $v, context, onCleanup, type Value, callback } from './reactive';

interface SheetOptions {
  readonly title?: string;
  readonly onDismiss?: () => void;
}
interface Body {
  children: readonly Child[];
  identity?: GlassIdentity;
  transition?: Value<string>;
  detached?: Value<boolean>;
  dragIndicator?: Value<string>;
  material?: Value<string>;
  background?: Value<string>;
  scrollable?: Value<boolean>;
  sizing?: Value<string>;
  presentationCornerRadius?: Value<number>;
  maxHeightRatio?: Value<number>;
  maxWidth?: Value<number>;
  bleed?: Value<boolean>;
  interactiveDismissDisabled?: Value<boolean>;
  label?: Value<string | undefined>;
  onDismissAttempt?: () => boolean;
}
const bodies = new WeakMap<BloomElement, Body>();

/** BottomSheet is a content descriptor. Outside a sheet its template paints nothing. */
export function BottomSheet(...children: Child[]): BloomElement {
  const node: BloomElement = el('template');
  const body: Body = { children };
  bodies.set(node, body);
  node.$own = {
    glassID: (id: Value<string>, namespace: Value<object>) => {
      body.identity = { id, namespace };
    },
    glassTransition: (transition: Value<string>) => {
      body.transition = transition;
    },
    detached: (value: Value<boolean> = true) => {
      body.detached = value;
    },
    dragIndicator: (value: Value<string>) => {
      body.dragIndicator = value;
    },
    material: (value: Value<string>) => {
      body.material = value;
    },
    // `.presentationBackground(.clear)`: the sheet's own fill in place of its material; clear, its content stands on the backdrop alone
    // (a story's card over Bloom's one backdrop), and a matched sheet unfolds only what it draws.
    presentationBackground: (value: Value<string>) => {
      body.background = value;
    },
    scrollable: (value: Value<boolean> = true) => {
      body.scrollable = value;
    },
    sizing: (value: Value<string>) => {
      body.sizing = value;
    },
    presentationCornerRadius: (value: Value<number>) => {
      body.presentationCornerRadius = value;
    },
    // `.maxHeightRatio(0.83)`: the sheet is at most that share of the window's height (the original Ask Alia sheet's 0.83).
    maxHeightRatio: (value: Value<number>) => {
      body.maxHeightRatio = value;
    },
    // `.maxWidth(600)`: the widest the sheet grows, in points, centred in a wider window (800 when it says none).
    maxWidth: (value: Value<number>) => {
      body.maxWidth = value;
    },
    // `.manualActivation()`: which gesture moves the sheet on a touch screen (the handle's own, or the body's). On the DOM the grip is the one
    // handle and a body that scrolls keeps its scroll, which is that mode already: nothing more to set.
    manualActivation: (_value?: Value<boolean>) => {},
    bleed: (value: Value<boolean> = true) => {
      body.bleed = value;
    },
    interactiveDismissDisabled: (value: Value<boolean> = true) => {
      body.interactiveDismissDisabled = value;
    },
    label: (value: Value<string>) => {
      body.label = value;
    },
    onDismissAttempt: (allow: () => boolean) => {
      body.onDismissAttempt = callback(allow);
    },
  };
  return node;
}

export function m$sheet(
  node: Node,
  open: Value<boolean>,
  content: () => Node,
  options?: Value<SheetOptions>,
  dismissState?: () => void,
): Node {
  const scope = context();
  const motion = sheetGlassMotion();
  let body: Body | undefined;
  const dismiss = () => {
    if (body?.onDismissAttempt?.() !== false) ($v(options)?.onDismiss ?? dismissState)?.();
  };
  function mountBody(root: HTMLElement, panel: HTMLElement, inner: HTMLElement) {
    // The sheet's content, and every view it draws later (a branch, a screen's own regions), is built under what closes the sheet
    // (`sheetDismiss`: a top toolbar in it, a screen's, is the sheet's chrome and ends with its close) and with no Back of the stack under the
    // sheet (the screen it was opened from is not the sheet's: a toolbar in the sheet has no `navigationBack`).
    const release = mount(
      () =>
        $provide(
          [
            [environmentValues.sheetDismiss, dismiss],
            [environmentValues.navigationBack, undefined],
          ],
          () => build(root, panel),
        ),
      inner,
      undefined,
      scope ?? undefined,
    );
    function build(root: HTMLElement, panel: HTMLElement) {
      const child = content();
      const single = Array.isArray(child) && child.length === 1 ? child[0] : child;
      body = single instanceof HTMLElement ? bodies.get(single as BloomElement) : undefined;
      const descriptor = body;
      root.classList.add('bl-sheet-root');
      root.classList.toggle('bl-bottom-sheet-root', !!descriptor);
      ownCall(surface, 'label', [$r(() => $v(descriptor?.label) ?? $v(options)?.title)]);
      if (!descriptor) return child;
      bind(descriptor.detached ?? false, (value) =>
        root.classList.toggle('bl-sheet-detached', value),
      );
      bind(
        $r(() =>
          $v(descriptor.background) != null ? 'flat' : ($v(descriptor.material) ?? 'surface'),
        ),
        (value) => panel.classList.toggle('bl-material', value !== 'flat'),
      );
      bind(descriptor.background, (value) => {
        const fill = value == null ? undefined : color(value);
        const clear = fill === 'transparent' || value === 'clear';
        root.classList.toggle('bl-sheet-clear', clear);
        if (fill == null || clear) panel.style.removeProperty('background-color');
        else panel.style.backgroundColor = fill;
      });
      bind(descriptor.sizing ?? 'content', (value) => {
        root.classList.toggle('bl-sheet-fill', value === 'fill');
        // `.sizing(.fullScreen)`: the window, edge to edge (SwiftUI's full-screen cover), its content padding the safe area itself.
        root.classList.toggle('bl-sheet-full', value === 'full-screen');
      });
      // `.presentationCornerRadius(34)`: the panel's corner (its top ones, or all four when it is detached).
      bind(descriptor.presentationCornerRadius, (value) => {
        if (value == null) root.style.removeProperty('--bl-sheet-radius');
        else root.style.setProperty('--bl-sheet-radius', `${value}px`);
      });
      bind(descriptor.maxHeightRatio, (value) => {
        if (value == null || !Number.isFinite(value) || value <= 0)
          root.style.removeProperty('--bl-sheet-max-height');
        else root.style.setProperty('--bl-sheet-max-height', `${Math.min(1, value) * 100}dvh`);
      });
      bind(descriptor.maxWidth, (value) => {
        if (value == null || !Number.isFinite(value) || value <= 0)
          root.style.removeProperty('--bl-sheet-max-width');
        else root.style.setProperty('--bl-sheet-max-width', `${value}px`);
      });
      // `.bleed()`: the content runs to the panel's edges (and under the safe area), as a camera or a map does.
      bind(descriptor.bleed ?? false, (value) => root.classList.toggle('bl-sheet-bleed', !!value));
      bind(descriptor.scrollable ?? true, (value) =>
        root.classList.toggle('bl-sheet-own-scroll', !value),
      );
      const grip = el('div', 'bl-sheet-grip');
      grip.setAttribute('aria-hidden', 'true');
      bind(descriptor.dragIndicator ?? 'visible', (value) => {
        grip.hidden = value === 'hidden';
      });
      panel.prepend(grip);
      const removeDrag = installSheetDrag(
        panel,
        grip,
        () => !!$v(descriptor.interactiveDismissDisabled),
        dismiss,
      );
      onCleanup(() => {
        removeDrag();
        grip.remove();
      });
      const children = el('div', 'bl-sheet-content');
      insert(children, descriptor.children);
      return children;
    }
    return () => {
      motion.release();
      release();
      body = undefined;
    };
  }
  const surface = dialogSurface([], mountBody, (panel, show) =>
    motion.play(panel, body?.identity, $v(body?.transition), show),
  );
  // A controlled presentation asks its owner to close. A programmatic close only changes the binding.
  ownCall(surface, 'presented', [[open, dismiss]]);
  return node;
}
