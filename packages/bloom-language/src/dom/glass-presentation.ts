// A namespace belongs to one authored view instance. Never match unrelated controls by DOM ID.
import { $v, effect, onCleanup, type Value } from './reactive';

export interface GlassIdentity {
  id: Value<string>;
  namespace: Value<object>;
}

const namespaces = new WeakMap<object, Map<string, Set<HTMLElement>>>();

export function registerGlassSource(source: HTMLElement, identity: GlassIdentity): void {
  effect(() => {
    const namespace = $v(identity.namespace);
    const id = $v(identity.id);
    let members = namespaces.get(namespace);
    if (!members) {
      members = new Map();
      namespaces.set(namespace, members);
    }
    let controls = members.get(id);
    if (!controls) {
      controls = new Set();
      members.set(id, controls);
    }
    controls.add(source);
    onCleanup(() => {
      controls.delete(source);
      if (!controls.size) members.delete(id);
    });
  });
}

function findSource(identity?: GlassIdentity): HTMLElement | undefined {
  if (!identity) return;
  const matches = namespaces.get($v(identity.namespace))?.get($v(identity.id));
  return (
    matches &&
    Array.from(matches)
      .reverse()
      .find((node) => node.isConnected)
  );
}

// Two layers may have been presented from the same live control. The last one restores it.
const presentations = new WeakMap<HTMLElement, number>();

export function sheetGlassMotion() {
  let source: HTMLElement | undefined;
  let panel: HTMLElement | undefined;
  let motion: Animation | undefined;
  let expanded = false;
  let preference: MediaQueryList | undefined;
  const onPreference = () => {
    if (preference?.matches) release();
  };

  function release() {
    motion?.cancel();
    motion = undefined;
    preference?.removeEventListener?.('change', onPreference);
    preference = undefined;
    if (source) {
      const left = (presentations.get(source) ?? 1) - 1;
      if (left) presentations.set(source, left);
      else {
        presentations.delete(source);
        source.classList.remove('bl-sheet-glass-origin');
      }
    }
    panel?.parentElement?.classList.remove('bl-sheet-glass-matched');
    source = panel = undefined;
  }

  function play(
    target: HTMLElement,
    identity: GlassIdentity | undefined,
    transition: string | undefined,
    show: boolean,
  ) {
    const control = findSource(identity);
    const win = target.ownerDocument.defaultView;
    const reduce = win?.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!control || !win || !target.animate || transition === 'materialize' || reduce?.matches) {
      release();
      return;
    }
    if (source && source !== control) release();
    if (motion && motion.playState === 'running' && source === control && target === panel) {
      if (expanded !== show) motion.reverse();
      expanded = show;
      settle(motion, show);
      return motion;
    }
    motion?.cancel();
    expanded = show;
    if (!source) {
      source = control;
      presentations.set(control, (presentations.get(control) ?? 0) + 1);
      preference = reduce;
      preference?.addEventListener?.('change', onPreference);
    }
    panel = target;
    target.parentElement?.classList.add('bl-sheet-glass-matched');
    const from = control.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    if (!from.width || !from.height || !to.width || !to.height) {
      release();
      return;
    }
    const compact = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`;
    control.classList.add('bl-sheet-glass-origin');
    motion = target.animate(
      [{ transform: show ? compact : 'none' }, { transform: show ? 'none' : compact }],
      { duration: show ? 280 : 220, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'both' },
    );
    settle(motion, show);
    return motion;
  }

  function settle(current: Animation, show: boolean) {
    if (!show) return;
    // The expanded panel keeps its ordinary paint, focus and children. An interrupted entry
    // may have become an exit by the time this promise resolves.
    void current.finished.then(
      () => {
        if (motion === current && expanded) {
          current.cancel();
          motion = undefined;
        }
      },
      () => {},
    );
  }

  return { play, release };
}
