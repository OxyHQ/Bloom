import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import type { WebCssStyle } from '../styles/web-view-style';
import { useIsomorphicLayoutEffect } from '../theme/use-isomorphic-layout-effect';
import { materialHostSelector } from './web-material';

/**
 * How present a surface that paints the material is, without making it, or
 * anything above it, a BACKDROP ROOT.
 *
 * In Chromium an element with `opacity` below 1, any `filter` (`blur(0px)`
 * included: only `none` is safe), a `mask`, a `clip-path`, a `mix-blend-mode`
 * or a `backdrop-filter` of its own is where every backdrop filter under it
 * stops seeing: the material inside blurs nothing, loses its edge light, and
 * gets both back the moment the trigger goes away. A host that fades or dims
 * itself flickers flat for the whole fade; one left on `filter: blur(0px)` is
 * flat for good. So a surface never fades its host or an ancestor of one:
 *
 * - the host moves and scales with `transform` only;
 * - the material's own layers fade through `--bloom-surface-presence` (an
 *   element's OWN opacity does not cut its own backdrop filter), over
 *   `--bloom-surface-presence-ms`. Both inherit, so a material host nested in
 *   the content fades with it;
 * - the content fades piece by piece: {@link useSurfacePresenceContent} gives
 *   each subtree that holds no material host its own opacity, and walks into
 *   the ones that do, so no material host ever has a fading ancestor.
 *
 * Dims (disabled, pressed, closed) are presences below 1 that stay. Native has
 * no backdrop filter, so there the host keeps its own opacity, and a host at
 * full presence takes none, leaving a caller's own `opacity` in force.
 */
export function surfacePresenceStyle(presence: number, duration = 0): WebCssStyle {
  if (Platform.OS !== 'web') {
    const opacity = clampPresence(presence);
    return opacity >= 1 ? {} : { opacity };
  }
  return surfacePresenceVars(presence, duration);
}

/** The two variables the material's layers read; web only. */
export function surfacePresenceVars(presence: number, duration = 0): WebCssStyle {
  return {
    '--bloom-surface-presence': String(clampPresence(presence)),
    '--bloom-surface-presence-ms': `${Math.max(0, duration)}ms`,
  };
}

function clampPresence(presence: number): number {
  return Number.isFinite(presence) ? Math.min(1, Math.max(0, presence)) : 1;
}

export interface SurfacePresenceContentOptions {
  /** 0 is gone, 1 fully present; anything between is a dim that stays. */
  presence: number;
  /** How long a change of `presence` takes, in ms. 0 jumps. */
  duration?: number;
  /** CSS easing of the fade. */
  easing?: string;
  /** A blur, in px, the content starts from at presence 0 and loses on the way to 1. */
  blur?: number;
  /**
   * For a surface whose exit plays on a detached copy after it unmounts (a
   * Reanimated `exiting`): fade it out over this many ms as it leaves.
   */
  exit?: number;
}

interface Touched {
  opacity: string;
  transition: string;
  filter: string;
  boxShadow: string;
  base: number;
  setOpacity: string;
  setFilter: string;
  setShadow: string;
}

type HostNode = HTMLElement;

function resolveNode(target: unknown): HostNode | null {
  const node =
    target && typeof target === 'object' && 'current' in (target as object)
      ? (target as { current: unknown }).current
      : target;
  if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return null;
  return node;
}

/**
 * The pieces of `root` to fade so that no material host is under any of them:
 * the root itself when it holds no material host, otherwise every child subtree
 * that holds none, walking into the ones that do (and into a host's own
 * content, since its layers already fade through the presence variables).
 */
export function surfacePresenceTargets(
  root: Element,
  material = materialHostSelector(),
): Element[] {
  return Array.from(presenceNodes(root, material).targets);
}

function presenceNodes(root: Element, material = materialHostSelector()) {
  const hosts = material ? Array.from(root.querySelectorAll(material)) : [];
  const branches = new Set<Element>();
  if (material && root.matches(material)) branches.add(root);
  // Each material-bearing branch is marked once, including shared ancestors.
  // The chat subtree only needs a single selector query when it changes.
  for (const host of hosts) {
    for (let node: Element | null = host; node && !branches.has(node); node = node.parentElement) {
      branches.add(node);
      if (node === root) break;
    }
  }
  const targets = new Set<Element>();
  // A host without a style engine (a server render, a fake DOM) has no boxless wrappers to look through.
  const boxDisplay = (node: Element) =>
    typeof getComputedStyle === 'function' ? getComputedStyle(node).display : undefined;
  const visit = (node: Element) => {
    // A boxless gesture wrapper passes its presence to the painted children.
    if (!branches.has(node) && boxDisplay(node) !== 'contents') {
      targets.add(node);
      return;
    }
    for (const child of Array.from(node.children)) visit(child);
  };
  visit(root);
  return { targets, hosts };
}

/**
 * Make the browser compute the material layers at their current presence, so the
 * next change of `--bloom-surface-presence` transitions from it instead of from
 * whatever the layers last painted.
 */
function flushMaterialLayers(root: Element, hosts: Element[]): void {
  const material = materialHostSelector();
  if (!material) return;
  if (root.matches(material)) void getComputedStyle(root).opacity;
  // A host's layers are computed with the host, so reading the host commits them.
  for (const host of hosts) void getComputedStyle(host).opacity;
}

/**
 * False on the frame a surface mounts and true from the frame after, then
 * `open`: a surface that mounts already open (a tooltip, a toast) needs one
 * painted frame at presence 0 for its fade-in to have somewhere to start.
 * `mounted` is for a component that outlives its surface (it starts over each
 * time the surface mounts again).
 */
export function useEnteredPresence(open: boolean, mounted = true): boolean {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    if (!mounted) {
      setEntered(false);
      return;
    }
    if (typeof requestAnimationFrame === 'undefined') {
      setEntered(true);
      return;
    }
    let frame = 0;
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setEntered(true));
    });
    return () => {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
    };
  }, [mounted]);
  return entered && mounted && open;
}

/**
 * Fade or dim a material host's CONTENT (web), leaving the host and every
 * ancestor of a material host free of `opacity` and `filter`. Pass the host
 * itself (or the wrapper of its content) and the presence the host publishes
 * through {@link surfacePresenceStyle}; the two stay in step because both
 * follow the same number over the same duration.
 *
 * The first presence a surface mounts with lands without a transition (so a
 * surface that mounts at 0 and opens to 1 fades in, rather than out and back).
 * At 1 the content is handed back exactly as it was once the fade has run.
 * Inline styles this sets are restored only where React has not written the
 * property since, and content that mounts while dimmed is dimmed too. A piece
 * that comes to hold a material host mid-fade (React reused its node for new
 * content) is handed back before the frame paints.
 * No-op on native, where the host fades itself.
 */
// Platform is fixed for this module's lifetime. Native dims the host directly;
// it must not allocate the web DOM controller's refs, map or effects per surface.
export const useSurfacePresenceContent: (
  target: unknown,
  options: SurfacePresenceContentOptions,
) => void = Platform.OS === 'web' ? useWebSurfacePresenceContent : () => {};

function useWebSurfacePresenceContent(
  target: unknown,
  {
    presence,
    duration = 0,
    easing = 'ease-out',
    blur = 0,
    exit = 0,
  }: SurfacePresenceContentOptions,
): void {
  const touched = useRef(new Map<HostNode, Touched>());
  const mounted = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRoot = useRef<HostNode | null>(null);
  const isWeb = Platform.OS === 'web';
  const value = clampPresence(presence);
  useIsomorphicLayoutEffect(() => {
    if (!isWeb) return;
    const root = resolveNode(target);
    if (!root) return;
    lastRoot.current = root;
    const animate = mounted.current && duration > 0;
    mounted.current = true;
    const map = touched.current;
    const motion = { duration, easing, blur };

    if (settle.current) clearTimeout(settle.current);
    settle.current = null;
    if (value >= 1 && map.size === 0) return;
    applyPresence(root, map, value, animate ? 'animate' : 'instant', motion);
    // Content that changes while the presence is below 1, or still rising to it,
    // is reconciled before the frame paints: a piece that now holds a material
    // host is handed back (it would be a backdrop root over it) and its pieces
    // take the presence instead. Classes count, since one can make a host.
    const observer =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => applyPresence(root, map, value, 'mutation', motion));
    observer?.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    if (value >= 1) {
      settle.current = setTimeout(
        () => {
          observer?.disconnect();
          restorePresence(map, blur);
        },
        animate ? duration + 32 : 0,
      );
    }
    return () => observer?.disconnect();
  }, [isWeb, target, value, duration, easing, blur]);

  const exitRef = useRef({ exit, easing, blur });
  exitRef.current = { exit, easing, blur };
  useEffect(
    () => () => {
      if (settle.current) clearTimeout(settle.current);
      const root = lastRoot.current;
      const leave = exitRef.current;
      if (!root || leave.exit <= 0 || typeof requestAnimationFrame === 'undefined') return;
      // The surface is unmounting while its exit plays on a detached copy (a
      // Reanimated `exiting` moves these very nodes into it). A frame later they
      // are in that copy and still in the document, so the fade transitions.
      requestAnimationFrame(() => {
        if (!root.isConnected) return;
        for (const [key, val] of Object.entries(surfacePresenceVars(0, leave.exit)))
          root.style.setProperty(key, String(val));
        applyPresence(root, new Map(), 0, 'animate', {
          duration: leave.exit,
          easing: leave.easing,
          blur: leave.blur,
        });
      });
    },
    [],
  );
}

type PresenceMode = 'animate' | 'instant' | 'mutation' | 'progress';

/**
 * `animate` transitions every piece to `value`; `instant` lands it there;
 * `mutation` (content changed under a surface that is fading or dimmed) lands
 * new pieces and leaves those already headed for `value` to finish.
 */
function applyPresence(
  root: HostNode,
  map: Map<HostNode, Touched>,
  value: number,
  mode: PresenceMode,
  { duration, easing, blur }: { duration: number; easing: string; blur: number },
  cached?: ReturnType<typeof presenceNodes>,
): void {
  const timing = `${duration}ms ${easing}`;
  const { targets, hosts } = cached ?? presenceNodes(root);
  if (!cached) releaseStaleTargets(map, targets);
  const touch = (node: HostNode): Touched => {
    let entry = map.get(node);
    if (!entry) {
      const base = Number.parseFloat(getComputedStyle(node).opacity);
      entry = {
        opacity: node.style.opacity,
        transition: node.style.transition,
        filter: node.style.filter,
        boxShadow: node.style.boxShadow,
        base: Number.isFinite(base) ? base : 1,
        setOpacity: '',
        setFilter: '',
        setShadow: '',
      };
      map.set(node, entry);
    }
    return entry;
  };
  // Snapshot the authored paint before changing any siblings. Interleaving computed
  // opacity reads with inline writes makes the browser resolve the sheet for each piece.
  if (mode !== 'progress' || value === 0) {
    for (const node of targets) {
      if (node instanceof HTMLElement && (value < 1 || mode === 'animate')) touch(node);
    }
    if (value === 0) {
      for (const host of hosts) if (host instanceof HTMLElement) touch(host);
    }
  }
  let landed: HTMLElement[] | undefined;
  let shadowChanged = false;
  for (const node of targets) {
    if (!(node instanceof HTMLElement)) continue;
    if (value >= 1 && mode !== 'animate' && !map.has(node)) continue;
    const entry = touch(node);
    const opacity = String(entry.base * value);
    if (mode === 'mutation' && entry.setOpacity === opacity) continue;
    const instant = mode !== 'animate';
    node.style.transition = instant
      ? 'none'
      : [`opacity ${timing}`, blur > 0 ? `filter ${timing}` : null].filter(Boolean).join(', ');
    node.style.opacity = opacity;
    // CSSOM normalizes fractional values. Remember the inline value the browser
    // actually kept so the release can distinguish it from a later React write.
    entry.setOpacity = node.style.opacity;
    if (blur > 0) {
      entry.setFilter = value >= 1 ? 'none' : `blur(${blur * (1 - value)}px)`;
      node.style.filter = entry.setFilter;
    }
    if (instant && mode !== 'progress') {
      landed ??= [];
      landed.push(node);
    }
  }
  // A nested material host's layers already follow the inherited presence; its
  // shadow cannot, so a host that is gone drops it too (a shadow and `none`
  // interpolate). Dims keep their shadows.
  for (const host of hosts) {
    if (!(host instanceof HTMLElement)) continue;
    if (value > 0 && !map.has(host)) continue;
    const entry = touch(host);
    const shadow = value > 0 ? entry.boxShadow : 'none';
    if (mode !== 'animate' && entry.setShadow === shadow) continue;
    host.style.transition = mode === 'animate' ? `box-shadow ${timing}` : 'none';
    entry.setShadow = shadow;
    host.style.boxShadow = entry.setShadow;
    shadowChanged = true;
  }
  // Commit all starting paints together before a same-frame placement or reversal.
  if (landed) for (const node of landed) void getComputedStyle(node).opacity;
  if (mode === 'instant' || (mode === 'mutation' && (landed || shadowChanged))) {
    flushMaterialLayers(root, hosts);
  }
}

/**
 * Hands back, at once, every faded piece that is no longer one: it now holds a
 * material host (content swapped into a reused node), sits inside another
 * piece, or has left the surface. A piece left fading over a host it has come
 * to hold is a backdrop root for the rest of the fade.
 */
function releaseStaleTargets(map: Map<HostNode, Touched>, targets: Set<Element>): void {
  for (const [node, entry] of map) {
    if (targets.has(node) || !entry.setOpacity) continue;
    const transition = node.style.transition;
    node.style.transition = 'none';
    if (node.style.opacity === entry.setOpacity) node.style.opacity = entry.opacity;
    if (entry.setFilter && node.style.filter === entry.setFilter) node.style.filter = entry.filter;
    void getComputedStyle(node).opacity;
    node.style.transition = entry.setShadow ? transition : entry.transition;
    entry.setOpacity = '';
    entry.setFilter = '';
    if (!entry.setShadow) map.delete(node);
  }
}

function restorePresence(map: Map<HostNode, Touched>, blur: number): void {
  for (const [node, entry] of map) {
    if (entry.setOpacity && node.style.opacity === entry.setOpacity)
      node.style.opacity = entry.opacity;
    if (blur > 0 && entry.setFilter && node.style.filter === entry.setFilter)
      node.style.filter = entry.filter;
    if (entry.setShadow && node.style.boxShadow === entry.setShadow)
      node.style.boxShadow = entry.boxShadow;
    node.style.transition = entry.transition;
  }
  map.clear();
}

const REVEALED_HOST = '.bloom-btn--surface';

/** A selector list split on its top-level commas only (`:is(a, b)` stays whole). */
function splitSelectors(selectors: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of selectors) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (char === ',' && depth === 0) {
      out.push(current.trim());
      current = '';
    } else current += char;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

const withHost = (selectors: string, suffix: string) =>
  splitSelectors(selectors)
    .map((selector) => `${selector} ${suffix}`)
    .join(',\n');

/**
 * CSS for material controls revealed on hover or focus (a card's photo arrows, a
 * tile's controls). The revealing box never fades: it publishes a presence of 0
 * (or 1 where `shown` matches), the controls' layers follow it, and their
 * content and shadow fade on their own. A revealing box at `opacity: 0` would be
 * a backdrop root: every reveal would fade in flat and pop its blur in at the end.
 *
 * `scope` matches the revealing box at rest, `shown` where it is revealed, and
 * `rehide` (optional) where it hides again regardless (a drag in progress).
 * Emit it inside the same `@media` the reveal belongs to.
 */
export function surfaceRevealCss({
  scope,
  shown,
  rehide,
  duration = 150,
  easing = 'ease-out',
}: {
  scope: string;
  shown: string;
  rehide?: string;
  duration?: number;
  easing?: string;
}): string {
  const hide = (selectors: string) => `${selectors} {
  --bloom-surface-presence: 0;
}
${withHost(selectors, REVEALED_HOST)} {
  box-shadow: none;
}`;
  return `${scope} {
  --bloom-surface-presence-ms: ${duration}ms;
}
${withHost(scope, `${REVEALED_HOST} > *`)} {
  opacity: var(--bloom-surface-presence, 1);
  transition: opacity ${duration}ms ${easing};
}
${hide(scope)}
${shown} {
  --bloom-surface-presence: 1;
}
${withHost(shown, REVEALED_HOST)} {
  box-shadow: var(--bloom-btn-shadow, none);
}
${rehide ? hide(rehide) : ''}`;
}

/**
 * The host style and ref for a host whose presence is a plain number (a pressed
 * or disabled dim, a scroll-driven reveal): spread `style` on the host, hand it
 * `ref`, and its material and content follow `presence` without the host ever
 * taking an opacity on the web. Native gets the host opacity it always had.
 */
export function useSurfacePresence(
  presence: number,
  options: Omit<SurfacePresenceContentOptions, 'presence'> = {},
): { ref: (node: unknown) => void; style: WebCssStyle } {
  const [node, setNode] = useState<unknown>(null);
  useSurfacePresenceContent(node, { ...options, presence });
  return { ref: setNode, style: surfacePresenceStyle(presence, options.duration ?? 0) };
}

let surfaceProgressListener = 1_000_000;

/**
 * Scroll-driven material presence, without a React render for each scroll frame.
 * Web subscribes to the shared value and uses the same material/content ownership
 * as timed presence. Native callers keep an animated host opacity on the UI thread.
 */
export const useSurfacePresenceProgress: (target: unknown, progress: SharedValue<number>) => void =
  Platform.OS === 'web' ? useWebSurfacePresenceProgress : () => {};

/** A scroll-driven fade or a sheet reveal can coincide with a child's own
 * scroll opacity, animated SVG or blur. Let the browser multiply the two
 * paints. The paused effect inherits the parent's progress and adds to any
 * existing filters. No per-frame writes to the child's own animation. */
function syncProgressPaint(effects: Map<Element, Animation>, targets: Set<Element>): void {
  for (const [node, effect] of effects) {
    if (targets.has(node)) continue;
    effect.cancel();
    effects.delete(node);
  }
  for (const node of targets) {
    if (effects.has(node)) continue;
    const filter = 'opacity(var(--bloom-surface-presence, 1))';
    const effect = node.animate(
      { filter: [filter, filter] },
      {
        composite: 'add',
        duration: 1,
        fill: 'both',
      },
    );
    effect.pause();
    effect.currentTime = 0;
    effects.set(node, effect);
  }
}

function useWebSurfacePresenceProgress(target: unknown, progress: SharedValue<number>): void {
  useIsomorphicLayoutEffect(() => {
    const root = resolveNode(target);
    if (!root) return;
    const map = new Map<HostNode, Touched>();
    const effects = new Map<Element, Animation>();
    const additive =
      typeof root.animate === 'function' &&
      typeof KeyframeEffect !== 'undefined' &&
      'composite' in KeyframeEffect.prototype;
    const oldPresence = root.style.getPropertyValue('--bloom-surface-presence');
    const oldDuration = root.style.getPropertyValue('--bloom-surface-presence-ms');
    // A scroll or morph can update every frame. Its descendants only need to
    // be classified again when their DOM or material class actually changes.
    let nodes: ReturnType<typeof presenceNodes> | undefined;
    const release = () => {
      for (const effect of effects.values()) effect.cancel();
      effects.clear();
      restorePresence(map, 0);
      nodes = undefined;
    };
    root.style.setProperty('--bloom-surface-presence-ms', '0ms');
    let published: number | undefined;
    const update = () => {
      const value = clampPresence(progress.value);
      if (value === published && (nodes || value === 1)) return;
      if (value !== published) root.style.setProperty('--bloom-surface-presence', String(value));
      published = value;
      if (value >= 1) {
        observer?.disconnect();
        release();
        return;
      }
      if (!nodes) {
        observer?.observe(root, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['class'],
        });
        nodes = presenceNodes(root);
        if (additive) {
          syncProgressPaint(effects, nodes.targets);
          // Material hosts still own their shadows and inherit the same variable.
          // The flat pieces now have an independent paint effect.
          nodes.targets.clear();
        }
        releaseStaleTargets(map, nodes.targets);
      }
      applyPresence(
        root,
        map,
        value,
        'progress',
        { duration: 0, easing: 'linear', blur: 0 },
        nodes,
      );
    };
    const observer =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            nodes = undefined;
            update();
          });
    update();
    const listener = ++surfaceProgressListener;
    progress.addListener(listener, update);
    return () => {
      progress.removeListener(listener);
      observer?.disconnect();
      release();
      if (oldPresence) root.style.setProperty('--bloom-surface-presence', oldPresence);
      else root.style.removeProperty('--bloom-surface-presence');
      if (oldDuration) root.style.setProperty('--bloom-surface-presence-ms', oldDuration);
      else root.style.removeProperty('--bloom-surface-presence-ms');
    };
  }, [target, progress]);
}
