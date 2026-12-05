import { bind, doc, el, insert, type Child } from './core';
import { pinFrame } from './card-frame';
import type { BloomElement } from './nodes';
import { restoreFocus, tabbablesWithin } from './overlay';
import { context, effect, onCleanup, root, untrack, $v, type Value } from './reactive';

interface ChatShellSlots {
  readonly sidebar: Child;
  readonly mobileSidebar?: Child;
  /** The docked sidebar is folded to `collapsedSidebarWidth` (the narrow window's drawer has `navOpen` instead). */
  readonly sidebarCollapsed?: boolean;
  /** What a folded sidebar leaves of the column, in px: none by default. */
  readonly collapsedSidebarWidth?: number | string;
}

/** Keep the conversation and its visited navigation stable while the shared rail moves. */
export function AiChatShell(content: Child, slots: Value<ChatShellSlots>): BloomElement {
  const shell: BloomElement = el('div', 'bl-chat-shell');
  const navigation = doc().createElement('nav');
  navigation.className = 'bl-chat-nav';
  navigation.tabIndex = -1;
  const pane = el('div', 'bl-chat-pane');
  const shield = el('div', 'bl-chat-shield');
  shield.setAttribute('aria-hidden', 'true');
  const ownerContext = context();
  let releaseSidebar: (() => void) | undefined;
  let separateMobile = false;
  let builtForMobile = false;
  const removeSidebar = () => {
    releaseSidebar?.();
    releaseSidebar = undefined;
    navigation.replaceChildren();
  };
  const showSidebar = (mobile: boolean) => {
    if (releaseSidebar && (!separateMobile || builtForMobile === mobile)) return;
    removeSidebar();
    root(
      (dispose) => {
        releaseSidebar = dispose;
        const options = $v(slots);
        separateMobile = 'mobileSidebar' in options;
        builtForMobile = mobile;
        insert(navigation, mobile ? (options.mobileSidebar ?? options.sidebar) : options.sidebar);
      },
      true,
      ownerContext,
    );
  };
  insert(pane, content);
  // The pane is a pinned panel: the page scrolls over its frame (`card-frame.ts`, one frame for every shell).
  pinFrame(pane, true);
  shell.append(navigation, pane, shield);
  const wide = window.matchMedia('(min-width: 768px)');
  let open = false;
  let close = () => {};
  let trigger: Element | null = null;
  let collapsed = false;
  const sync = () => {
    const modal = !wide.matches && open;
    if (wide.matches || open) showSidebar(!wide.matches);
    else if (separateMobile && !builtForMobile) removeSidebar();
    navigation.inert = wide.matches ? collapsed : !open;
    pane.inert = modal;
    shell.dataset.open = String(open);
    if (modal && !trigger) {
      trigger = doc().activeElement;
      navigation.focus({ preventScroll: true });
    } else if (!modal && trigger) {
      restoreFocus(trigger, navigation);
      trigger = null;
    }
  };
  navigation.addEventListener('keydown', (event) => {
    if (!open || wide.matches || event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      const items = tabbablesWithin(navigation);
      const target = doc().activeElement;
      const last = items[items.length - 1];
      const wrap = event.shiftKey ? target === navigation || target === items[0] : target === last;
      if (wrap || !items.length) {
        event.preventDefault();
        (event.shiftKey ? last : items[0])?.focus();
      }
    }
  });
  // A docked sidebar folds: its column shrinks to `collapsedSidebarWidth` (animated) and the panel takes the room. What a folded sidebar
  // holds is out of the tab order and the accessibility tree until it is unfolded.
  effect(() => {
    const options = $v(slots);
    collapsed = !!options.sidebarCollapsed;
    shell.dataset.collapsed = String(collapsed);
    const width = options.collapsedSidebarWidth;
    const px = typeof width === 'number' ? width : Number.parseFloat(String(width ?? ''));
    shell.style.setProperty('--bl-chat-collapsed-width', `${Number.isFinite(px) ? px : 0}px`);
    untrack(sync);
  });
  shield.addEventListener('click', () => close());
  wide.addEventListener('change', sync);
  onCleanup(() => {
    wide.removeEventListener('change', sync);
    removeSidebar();
  });
  shell.$own = {
    navOpen: (binding: readonly [Value<boolean>, (next: boolean) => void]) => {
      close = () => binding[1](false);
      bind(binding[0], (value) => {
        open = value;
        sync();
      });
    },
  };
  sync();
  return shell;
}
