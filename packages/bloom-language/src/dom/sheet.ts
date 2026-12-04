// The DOM sheet presentation reuses the dialog layer for focus, Escape, scroll lock and backdrop.
import { bind, type Child, el, insert, mount, type Node } from './core';
import { ownCall } from './environment';
import { type BloomElement, dialogSurface } from './nodes';
import { $r, $v, context, type Value } from './reactive';

interface SheetOptions {
  readonly title?: string;
  readonly onDismiss?: () => void;
}
interface Body {
  children: readonly Child[];
  detached?: Value<boolean>;
  dragIndicator?: Value<string>;
  material?: Value<string>;
  scrollable?: Value<boolean>;
  sizing?: Value<string>;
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
    detached: (value: Value<boolean> = true) => {
      body.detached = value;
    },
    dragIndicator: (value: Value<string>) => {
      body.dragIndicator = value;
    },
    material: (value: Value<string>) => {
      body.material = value;
    },
    scrollable: (value: Value<boolean> = true) => {
      body.scrollable = value;
    },
    sizing: (value: Value<string>) => {
      body.sizing = value;
    },
    interactiveDismissDisabled: (value: Value<boolean> = true) => {
      body.interactiveDismissDisabled = value;
    },
    label: (value: Value<string>) => {
      body.label = value;
    },
    onDismissAttempt: (allow: () => boolean) => {
      body.onDismissAttempt = allow;
    },
  };
  return node;
}

export function m$sheet(
  node: Node,
  open: Value<boolean>,
  content: () => Node,
  options?: Value<SheetOptions>,
): Node {
  const scope = context();
  let body: Body | undefined;
  const dismiss = () => {
    if (body?.onDismissAttempt?.() !== false) $v(options)?.onDismiss?.();
  };
  const surface = dialogSurface([], (root, panel, inner) => {
    const release = mount(
      () => {
        const child = content();
        body = child instanceof HTMLElement ? bodies.get(child as BloomElement) : undefined;
        const descriptor = body;
        root.classList.add('bl-sheet-root');
        root.classList.toggle('bl-bottom-sheet-root', !!descriptor);
        ownCall(surface, 'label', [$r(() => $v(descriptor?.label) ?? $v(options)?.title)]);
        if (!descriptor) return child;
        bind(descriptor.detached ?? false, (value) =>
          root.classList.toggle('bl-sheet-detached', value),
        );
        bind(descriptor.material ?? 'surface', (value) =>
          panel.classList.toggle('bl-material', value !== 'flat'),
        );
        bind(descriptor.sizing ?? 'content', (value) =>
          root.classList.toggle('bl-sheet-fill', value === 'fill'),
        );
        bind(descriptor.scrollable ?? true, (value) =>
          root.classList.toggle('bl-sheet-own-scroll', !value),
        );
        const grip = el('div', 'bl-sheet-grip');
        grip.setAttribute('aria-hidden', 'true');
        bind(descriptor.dragIndicator ?? 'visible', (value) => {
          grip.hidden = value === 'hidden';
        });
        let start: number | undefined;
        grip.addEventListener('pointerdown', (event) => {
          if (event.button !== 0 || $v(descriptor.interactiveDismissDisabled)) return;
          start = event.clientY;
          grip.setPointerCapture(event.pointerId);
        });
        const reset = () => {
          start = undefined;
          panel.style.removeProperty('translate');
        };
        grip.addEventListener('pointermove', (event) => {
          if (start !== undefined)
            panel.style.translate = `0 ${Math.max(0, event.clientY - start)}px`;
        });
        grip.addEventListener('pointerup', (event) => {
          const travel = start === undefined ? 0 : event.clientY - start;
          reset();
          if (travel >= 48 && !$v(descriptor.interactiveDismissDisabled)) dismiss();
        });
        grip.addEventListener('lostpointercapture', reset);
        const children = el('div', 'bl-sheet-content');
        insert(children, descriptor.children);
        return [grip, children];
      },
      inner,
      undefined,
      scope ?? undefined,
    );
    return () => {
      release();
      body = undefined;
    };
  });
  // A controlled presentation asks its owner to close. A programmatic close only changes the binding.
  ownCall(surface, 'presented', [[open, dismiss]]);
  return node;
}
