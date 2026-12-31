// The DOM sheet presentation reuses the dialog layer for focus, Escape, scroll lock and backdrop.
import { bloomWord } from './bloom-words';
import { glass } from './glass';
import { installSheetDrag } from './sheet-drag';
import {
  type DetentOptions,
  observeSheetKeyboard,
  type PresentationDetent,
  type SheetDetents,
  sheetDetents,
} from './sheet-detents';
import { bind, type Child, el, insert, mount, type Node } from './core';
import { sheetGlassMotion, type GlassIdentity } from './glass-presentation';
import { $env, $provide, environmentValues, ownCall, type EnvironmentKey } from './environment';
import { presentationToolbar } from './top-toolbar';
import { coverBottomToolbar } from './bottom-toolbar-mode';
import { color } from './modifiers';
import { type BloomElement, type DialogAnchor, dialogSurface } from './nodes';
import { deferredLoad } from './route-views';
import {
  $derive,
  $r,
  $v,
  context,
  effect,
  onCleanup,
  untrack,
  userEffect,
  type Value,
  callback,
} from './reactive';

/** Navigation stacks can host a local detail with the same layout as a related route.
 * No route or URL is needed for content that follows a changing selection in its opener. */
export interface RelatedSheetHost {
  present(
    box: HTMLElement,
    compact: () => BloomElement,
    dismiss: () => void,
    beside: boolean,
    source?: HTMLElement,
  ): () => void;
}
export const relatedSheetHost: EnvironmentKey<RelatedSheetHost | undefined> = {
  name: 'relatedSheetHost',
  defaultValue: undefined,
};

interface SheetOptions {
  readonly related?: boolean;
  readonly beside?: boolean;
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
  backdrop?: Value<string>;
  scrollable?: Value<boolean>;
  sizing?: Value<string>;
  presentationCornerRadius?: Value<number>;
  maxHeightRatio?: Value<number>;
  maxWidth?: Value<number>;
  detents?: Value<readonly PresentationDetent[]>;
  detentOptions?: Value<DetentOptions | undefined>;
  bleed?: Value<boolean>;
  interactiveDismissDisabled?: Value<boolean>;
  label?: Value<string | undefined>;
  onDismissAttempt?: () => boolean;
  onDismissed?: () => unknown;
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
    backdrop: (value: Value<string>) => {
      body.backdrop = value;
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
    // `.presentationDetents([.medium, .large], selection: $detent)`: the heights the sheet rests at (`sheet-detents.ts`), and the one it rests
    // at, both ways.
    presentationDetents: (
      detents: Value<readonly PresentationDetent[]>,
      options?: Value<DetentOptions | undefined>,
    ) => {
      body.detents = detents;
      body.detentOptions = options;
    },
    // `.maxWidth(600)`: the widest the sheet grows, in points, centred in a wider window (800 when it says none).
    maxWidth: (value: Value<number>) => {
      body.maxWidth = value;
    },
    // `.manualActivation()`: which gesture moves the sheet on a touch screen (the handle's own, or the body's). On the DOM the toolbar's grabber is the one
    // handle and a body that scrolls keeps its scroll, which is that mode already: nothing more to set.
    manualActivation: (_value?: Value<boolean>) => {},
    // `.keyboardAvoiding(false)`: the keyboard rises over the sheet (Android's). A page's keyboard already overlays it on the DOM.
    keyboardAvoiding: (_value?: Value<boolean>) => {},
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
    // `.onDismissed { … }`: once the sheet has gone, its exit motion finished, however it was closed (the presenting dialog's own, `nodes.ts`).
    onDismissed: (fn: () => unknown) => {
      body.onDismissed = callback(fn);
    },
  };
  return node;
}

/**
 * A clear sheet (`.presentationBackground(.transparent)`) has no panel to press: a tap on the empty room around its content (a
 * view that paints nothing, under nothing that paints: a story's page beside its card) is a tap on the backdrop under it, which
 * closes the sheet as every presentation's does (the backdrop's own press, so `.dismissOnBackdrop(false)` holds). A tap on what
 * the sheet draws (a card, a button, a text, a picture) stays its own, and a drag (the sheet's own, or a swipe) presses nothing.
 */
function forwardClearTaps(root: HTMLElement, panel: HTMLElement): () => void {
  let down: { x: number; y: number } | undefined;
  const onDown = (event: PointerEvent) => {
    down = { x: event.clientX, y: event.clientY };
  };
  const onClick = (event: MouseEvent) => {
    const from = down;
    down = undefined;
    if (!root.classList.contains('bl-sheet-clear') || event.defaultPrevented) return;
    if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 10) return;
    if (!emptyRoom(event.target, panel)) return;
    root.querySelector<HTMLButtonElement>(':scope > .bl-backdrop')?.click();
  };
  panel.addEventListener('pointerdown', onDown, true);
  panel.addEventListener('click', onClick);
  return () => {
    panel.removeEventListener('pointerdown', onDown, true);
    panel.removeEventListener('click', onClick);
  };
}

const PRESSABLE =
  'button, a, input, textarea, select, label, summary, [role=button], [role=link], [role=slider], [contenteditable], .bl-pressable, img, video, svg, canvas, iframe';

/** Whether `target` is the empty room of `panel`: it and every view up to the panel paint nothing, hold no text and take no press. */
function emptyRoom(target: EventTarget | null, panel: HTMLElement): boolean {
  if (!(target instanceof HTMLElement) || !panel.contains(target)) return false;
  if (target.closest(PRESSABLE)) return false;
  if (Array.from(target.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim()))
    return false;
  for (let view: HTMLElement | null = target; view; view = view.parentElement) {
    const style = getComputedStyle(view);
    const fill = style.backgroundColor;
    const painted =
      (fill !== '' && fill !== 'transparent' && fill !== 'rgba(0, 0, 0, 0)') ||
      (style.backgroundImage !== '' && style.backgroundImage !== 'none');
    if (painted) return false;
    if (view === panel) break;
  }
  return true;
}

/** Build the contents once per opening. The stack moves their box between a card and
 * the original BottomSheet, including its detents. Covering the opener suspends the
 * presentation but keeps the contents (for example an unsent reply) until dismissal. */
function relatedSheet(
  host: RelatedSheetHost,
  beside: boolean,
  source: HTMLElement | undefined,
  open: Value<boolean>,
  content: () => Node,
  dismiss: () => void,
) {
  const visible = $derive(() => $v(open));
  const active = $env(environmentValues.screenActive);
  userEffect(() => {
    if (!visible()) return;
    const box = el('div', 'bl-navigation-screens bl-navigation-screen');
    let descriptor: Body | undefined;
    const close = () => {
      if (descriptor?.onDismissAttempt?.() !== false) dismiss();
    };
    untrack(() =>
      $provide(
        [
          [relatedSheetHost, undefined],
          [environmentValues.sheetDismiss, close],
          [environmentValues.navigationBack, undefined],
          [environmentValues.rootToolbarLeading, undefined],
          [environmentValues.rootToolbarTrailing, undefined],
          [environmentValues.bottomToolbarSlot, null],
        ],
        () => {
          const child = content();
          const single = Array.isArray(child) && child.length === 1 ? child[0] : child;
          descriptor =
            single instanceof HTMLElement ? bodies.get(single as BloomElement) : undefined;
          insert(box, descriptor?.children ?? child);
        },
      ),
    );
    const compact = () => {
      const sheet = BottomSheet(box);
      if (descriptor)
        bodies.set(sheet, {
          ...descriptor,
          children: [box],
          onDismissAttempt: undefined,
          onDismissed: undefined,
        });
      return sheet;
    };
    effect(() => {
      if (active() === false) return;
      const detach = untrack(() => host.present(box, compact, close, beside, source));
      onCleanup(detach);
    });
    onCleanup(() => descriptor?.onDismissed?.());
  });
}

export function m$sheet(
  node: Node,
  open: Value<boolean>,
  content: () => Node,
  options?: Value<SheetOptions>,
  dismissState?: () => void,
): Node {
  const source = node instanceof HTMLElement ? node : undefined;
  const placement = untrack(() => $v(options));
  const host = untrack(() =>
    placement?.related || placement?.beside ? $env(relatedSheetHost)() : undefined,
  );
  if (host) {
    relatedSheet(host, !!placement?.beside, source, open, content, () =>
      ($v(options)?.onDismiss ?? dismissState)?.(),
    );
    return node;
  }
  const scope = context();
  const motion = sheetGlassMotion();
  let body: Body | undefined;
  /** The open sheet's detents, when its BottomSheet declares them. */
  let detents: SheetDetents | undefined;
  /** What the last sheet drawn runs once it has gone (`.onDismissed`): kept past its release, which comes first. */
  let dismissed: (() => unknown) | undefined;
  const dismiss = () => {
    if (body?.onDismissAttempt?.() !== false) ($v(options)?.onDismiss ?? dismissState)?.();
  };
  function mountBody(root: HTMLElement, panel: HTMLElement, inner: HTMLElement) {
    // The sheet's content, and every view it draws later (a branch, a screen's own regions), is built under what closes the sheet
    // (`sheetDismiss`: a top toolbar in it, a screen's, is the sheet's chrome and ends with its close) and with no Back of the stack under the
    // sheet (the screen it was opened from is not the sheet's: a toolbar in the sheet has no `navigationBack`).
    const mountContent = () =>
      mount(
        () =>
          $provide(
            [
              [environmentValues.sheetDismiss, dismiss],
              [environmentValues.navigationBack, undefined],
              [environmentValues.rootToolbarLeading, undefined],
              [environmentValues.rootToolbarTrailing, undefined],
              // What the sheet holds asks nothing of the app's bottom toolbar: it is not a screen of the stack.
              [environmentValues.bottomToolbarSlot, null],
            ],
            () => build(root, panel),
          ),
        inner,
        undefined,
        scope ?? undefined,
      );
    let released = false;
    let release = mountContent();
    function build(root: HTMLElement, panel: HTMLElement) {
      const child = content();
      const single = Array.isArray(child) && child.length === 1 ? child[0] : child;
      body = single instanceof HTMLElement ? bodies.get(single as BloomElement) : undefined;
      const descriptor = body;
      root.classList.add('bl-sheet-root');
      root.classList.toggle('bl-bottom-sheet-root', !!descriptor);
      ownCall(surface, 'label', [$r(() => $v(descriptor?.label) ?? $v(options)?.title)]);
      // A lazy view drawn in a Deferred (`.sheet(open) { Deferred { ShareSheet() } placeholder: { … } }`, the view a `BottomSheet`) is its
      // placeholder until its chunk loads, and the BottomSheet it then draws would be a template inside a plain sheet, painting nothing (an empty
      // panel). Once it has loaded the content is built again, in the same task, so the sheet reads its BottomSheet as when it was in the page's entry.
      const loading = descriptor ? undefined : deferredLoad(single);
      if (loading)
        void loading.then(() => {
          if (released) return;
          release();
          release = mountContent();
          detents?.open();
        });
      dismissed = descriptor?.onDismissed;
      if (!descriptor) return child;
      bind(descriptor.detached ?? false, (value) =>
        root.classList.toggle('bl-sheet-detached', value),
      );
      bind(
        $r(() =>
          $v(descriptor.background) != null ? 'flat' : ($v(descriptor.material) ?? 'surface'),
        ),
        (value) => glass(panel, value !== 'flat', 'overlay'),
      );
      // Preserve the modal target, focus trap and Escape even for a clear backdrop.
      bind(descriptor.backdrop, (value) => {
        const layer = root.querySelector<HTMLElement>(':scope > .bl-backdrop');
        if (!layer) return;
        if (value == null) {
          layer.style.removeProperty('--scrim-color');
          layer.style.removeProperty('--scrim-filter');
        } else {
          layer.style.setProperty(
            '--scrim-color',
            value === 'clear' ? 'transparent' : (color(value) ?? 'transparent'),
          );
          layer.style.setProperty('--scrim-filter', 'none');
        }
      });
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
      // A full-screen sheet (the stories viewer) hides the app's bottom toolbar while it is up, through `.hidden`'s motion, and gives it back
      // as it closes (`docs/toolbar-contract.md` §10).
      let cover: (() => void) | undefined;
      const uncover = () => {
        cover?.();
        cover = undefined;
      };
      effect(() => {
        if ($v(open) && $v(descriptor.sizing) === 'full-screen') cover ??= coverBottomToolbar();
        else uncover();
      });
      onCleanup(uncover);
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
      // The sheet's header is Bloom's TopToolbar (toolbar contract §5, ADR 0018), and the grabber is the first member of the top chrome stack the sheet's chrome is
      // (ADR 0020): it is in the box of the toolbar that speaks for the sheet, its first row, so the grabber, the toolbar's row and what the toolbar holds under it are one
      // chrome with one fill and one edge, the edge fading the content from the foot of the whole, never from under the grabber. That toolbar is the screen's the sheet
      // holds (its title, its actions, the sheet's close), sticky in the body; a sheet that holds no screen with a toolbar keeps the grabber in its own bare toolbar
      // (`.bl-sheet-toolbar`), the panel's first row above the body, where nothing scrolls under it. Both are the sheet's handle (`data-sheet-header`,
      // `sheet-drag.ts`). The sheet's toolbar is built with nothing of the sheet's (no close, no Back): its title and close are the screen's.
      const grabber = el('div', 'bl-top-toolbar-grabber');
      grabber.setAttribute('aria-hidden', 'true');
      const bare = presentationToolbar();
      bare.classList.add('bl-sheet-toolbar');
      bare.setAttribute('data-bare', '');
      // Nothing scrolls under it (it is above the body): it draws no edge, only the grabber.
      ownCall(bare, 'scrollEdge', ['none']);
      panel.prepend(bare);
      const children = el('div', 'bl-sheet-content');
      insert(children, descriptor.children);
      /** The toolbar of the screen the sheet holds: the first one of its content that is not inside another screen's. */
      let speaker: BloomElement | undefined;
      /** No grabber where the sheet says so, nor on a full-screen sheet (the window has no edge to pull). */
      let grabberHidden = false;
      const hostGrabber = (bar: BloomElement | undefined, g: HTMLElement | null) =>
        (bar?.$own?.hostGrabber as ((g: HTMLElement | null) => void) | undefined)?.(g);
      // The grabber goes to the toolbar that speaks for the sheet, else to the bare one. A hidden one is given back and the bare toolbar is hidden, so it is an empty
      // toolbar (not drawn, `nodes.css`) and reserves no strip: a toolbar that holds the grabber is drawn though it is empty (`dialog.css`), and that rule outranked
      // `[hidden]` (a grabber over Mention's stories viewer).
      const placeGrabber = () => {
        const holder = grabberHidden ? undefined : (speaker ?? bare);
        if (holder !== bare) hostGrabber(bare, null);
        if (speaker && holder !== speaker) hostGrabber(speaker, null);
        if (holder) hostGrabber(holder, grabber);
        bare.hidden = holder !== bare;
      };
      const markSpeaker = () => {
        // One that still speaks for the sheet keeps it: a conversation streaming its rows looks no further.
        if (speaker && children.contains(speaker)) return;
        let own: BloomElement | undefined;
        for (const bar of children.querySelectorAll<BloomElement>('.bl-top-toolbar')) {
          const outer = bar.parentElement?.closest('.bl-top-toolbar-viewport');
          if (outer && children.contains(outer)) continue;
          own = bar;
          break;
        }
        if (speaker && speaker !== own) hostGrabber(speaker, null);
        speaker?.removeAttribute('data-sheet-header');
        own?.setAttribute('data-sheet-header', '');
        speaker = own;
        placeGrabber();
      };
      // A handle can own dismissal itself. Keep Escape and backdrop handling on the
      // presentation, and leave the normal toolbar close when there is no handle.
      const closeWithHandle = () => {
        if (grabber.hasAttribute('data-dismiss')) dismiss();
      };
      grabber.addEventListener('click', closeWithHandle);
      grabber.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        closeWithHandle();
      });
      bind(
        $r(() =>
          $v(descriptor.sizing) === 'full-screen' ? 'hidden' : $v(descriptor.dragIndicator),
        ),
        (indicator) => {
          grabberHidden = indicator === 'hidden';
          const only = indicator === 'handle-only' && !descriptor.detents;
          grabber.toggleAttribute('data-dismiss', only);
          if (only) {
            grabber.removeAttribute('aria-hidden');
            grabber.setAttribute('aria-label', bloomWord('close'));
            grabber.setAttribute('role', 'button');
            grabber.tabIndex = 0;
          } else {
            grabber.setAttribute('aria-hidden', 'true');
            grabber.removeAttribute('aria-label');
            grabber.removeAttribute('role');
            grabber.removeAttribute('tabindex');
          }
          placeGrabber();
        },
      );
      // Found before the sheet is painted (its content is built by now), and again when a screen comes in later (a deferred one, a step).
      markSpeaker();
      const screensComing =
        typeof MutationObserver === 'undefined' ? null : new MutationObserver(markSpeaker);
      screensComing?.observe(children, { childList: true, subtree: true });
      const rests = descriptor.detents
        ? sheetDetents(
            root,
            panel,
            () => $v(descriptor.detents) ?? [],
            () => $v(descriptor.detentOptions),
          )
        : undefined;
      detents = rests;
      // The app writing the selection or the list moves the open sheet to it.
      if (rests)
        effect(() => {
          $v(descriptor.detents);
          $v($v(descriptor.detentOptions)?.selection?.[0]);
          untrack(() => rests.update());
        });
      // The keyboard pushes the sheet: the root's foot is above it (`--bl-sheet-keyboard`), and a sheet with detents measures its
      // rests in what is left.
      const stopKeyboard = observeSheetKeyboard(root);
      const removeDrag = installSheetDrag(
        panel,
        grabber,
        () => !!$v(descriptor.interactiveDismissDisabled),
        dismiss,
        rests,
      );
      const removeClearTap = forwardClearTaps(root, panel);
      onCleanup(() => {
        removeDrag();
        removeClearTap();
        rests?.dispose();
        if (detents === rests) detents = undefined;
        stopKeyboard();
        root.classList.remove('bl-sheet-detents', 'bl-sheet-below-top');
        for (const name of ['--bl-sheet-track', '--bl-sheet-hidden'])
          root.style.removeProperty(name);
        panel.style.removeProperty('--bl-sheet-y');
        screensComing?.disconnect();
        hostGrabber(speaker, null);
        speaker?.removeAttribute('data-sheet-header');
        speaker = undefined;
        bare.remove();
      });
      return children;
    }
    return () => {
      released = true;
      motion.release();
      release();
      body = undefined;
    };
  }
  const surface = dialogSurface([], mountBody, (panel, show) => {
    // In the window now: a sheet with detents reads its rests and rests at its selection before it is painted.
    if (show) detents?.open();
    return motion.play(panel, body?.identity, $v(body?.transition), show);
  });
  // The sheet descriptor, like .dialog, is not itself attached to the page.
  (surface as DialogAnchor).$source = source;
  ownCall(surface, 'onDismissed', [() => dismissed?.()]);
  // A controlled presentation asks its owner to close. A programmatic close only changes the binding.
  ownCall(surface, 'presented', [[open, dismiss]]);
  return node;
}
