// An ordinary pressable stays in its own row. Only a hold mounts a tray.
// Its content and its hit targets live exactly as long as that presentation.
import { Backdrop } from './backdrop';
import { bind, el, insert, type Child } from './core';
import { placeCard } from './floating';
import { followAnchor, followHold, holdViewport } from './follow-hold';
import { glass } from './glass';
import { m$onLongPress, m$onPress, m$size, m$style } from './modifiers';
import { Button, type BloomElement } from './nodes';
import {
  closeLayer,
  focusOnOpen,
  mountSurface,
  openLayer,
  restoreFocus,
  unmountSurface,
  type Layer,
} from './overlay';
import { $v, context, onCleanup, root, untrack, type Value } from './reactive';

const OPTION = 'button.bl-hold-option';
const actions = new WeakMap<HTMLElement, () => void>();

export function HoldOption(
  content: Child,
  label: Value<string>,
  press: Value<() => unknown>,
): BloomElement {
  const button = Button(content);
  button.classList.add('bl-hold-option');
  m$style(button, 'plain');
  m$size(button, 'compact');
  bind(label, (name) => {
    button.setAttribute('aria-label', name);
    button.title = name;
  });
  actions.set(button, () => $v(press)());
  return button;
}

function present(
  trigger: HTMLElement,
  label: string,
  content: () => Child,
  close: () => void,
  held: boolean,
) {
  const modal = el('div', 'bl-hold-picker');
  const scrim = Backdrop(undefined, 'bl-hold-scrim');
  scrim.tabIndex = -1;
  scrim.setAttribute('aria-hidden', 'true');
  scrim.addEventListener('click', close);
  const panel = el('div', 'bl-hold-tray bl-surface');
  panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', label);
  panel.setAttribute('aria-modal', 'true');
  glass(panel, true, 'overlay');
  modal.append(scrim, panel);
  const layer: Layer = { root: modal, panel, children: new Set(), dismiss: close, opener: trigger };
  let source: DOMRect;
  const place = () => {
    if (!trigger.isConnected) {
      close();
      return;
    }
    const { rect, left: x, top: y, width, height } = holdViewport(trigger);
    source = rect;
    scrim.style.setProperty('--bl-hold-x', `${rect.left + rect.width / 2}px`);
    scrim.style.setProperty('--bl-hold-y', `${rect.top + rect.height / 2}px`);
    scrim.style.setProperty('--bl-hold-radius', `${Math.min(rect.height, rect.width) / 2}px`);
    const panelWidth = panel.offsetWidth;
    const panelHeight = panel.offsetHeight;
    const anchor = {
      left: rect.left - x,
      right: rect.right - x,
      top: rect.top - y,
      bottom: rect.bottom - y,
    };
    const box = placeCard(anchor, panelWidth, panelHeight, width, height, {
      side: 'top',
      align: 'start',
      offset: 6,
      alignOffset: Math.min(0, (rect.width - 64) / 2),
    });
    const top = box.top ?? height - (box.bottom ?? 0) - panelHeight;
    modal.style.setProperty('--bl-tray-left', `${x + box.left}px`);
    modal.style.setProperty('--bl-tray-top', `${y + top}px`);
    panel.style.transformOrigin = `${box.originX}px ${box.side === 'top' ? 'bottom' : 'top'}`;
  };
  panel.addEventListener('click', (e) => {
    const button = e.target instanceof Element ? e.target.closest<HTMLElement>(OPTION) : null;
    const choose = button && panel.contains(button) && panel.isConnected && actions.get(button);
    if (!choose) return;
    e.stopPropagation();
    close();
    choose();
  });
  panel.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const options = Array.from(panel.querySelectorAll<HTMLButtonElement>(OPTION));
    if (!options.length) return;
    e.preventDefault();
    e.stopPropagation();
    const index = options.indexOf(document.activeElement as HTMLButtonElement);
    const step =
      (e.key === 'ArrowRight') !== (panel.closest('[dir]')?.getAttribute('dir') === 'rtl') ? 1 : -1;
    const next =
      e.key === 'End'
        ? options.length - 1
        : e.key === 'Home' || index < 0
          ? 0
          : (index + step + options.length) % options.length;
    options[next]?.focus();
  });
  insert(panel, content());
  mountSurface(modal, trigger);
  openLayer(layer);
  trigger.setAttribute('aria-expanded', 'true');
  const unfollow = followAnchor(trigger, panel, place);
  const stop = held
    ? followHold(panel, { selector: OPTION, anchor: () => source, dismiss: close })
    : undefined;
  onCleanup(() => {
    stop?.();
    unfollow();
    trigger.setAttribute('aria-expanded', 'false');
    closeLayer(layer);
    restoreFocus(trigger, modal);
    unmountSurface(modal);
  });
  place();
  focusOnOpen(panel, panel.querySelector(OPTION));
}

// trigger is a label, as in Menu. The original button is the only focus stop.
export function HoldPicker(
  trigger: Child,
  label: Value<string>,
  press: Value<() => unknown>,
  tray: Value<() => Child>,
): BloomElement {
  const host = el('span', 'bl-hold-trigger');
  insert(host, trigger);
  const control = (host.firstElementChild as HTMLElement | null) ?? host;
  const given = context();
  let dispose: (() => void) | undefined;
  const dismiss = () => {
    const end = dispose;
    dispose = undefined;
    end?.();
  };
  const show = (held: boolean) => {
    if (dispose || !control.isConnected || control.getAttribute('aria-disabled') === 'true') return;
    untrack(() =>
      root(
        (end) => {
          dispose = end;
          present(control, $v(label), $v(tray), dismiss, held);
        },
        true,
        given,
      ),
    );
  };
  control.setAttribute('aria-haspopup', 'dialog');
  control.setAttribute('aria-expanded', 'false');
  bind(label, (name) => control.setAttribute('aria-label', name));
  m$onPress(control, () => {
    if (!dispose) $v(press)();
  });
  m$onLongPress(control, () => show(true));
  control.addEventListener('keydown', (e) => {
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10') || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      show(false);
    }
  });
  onCleanup(dismiss);
  return host;
}
