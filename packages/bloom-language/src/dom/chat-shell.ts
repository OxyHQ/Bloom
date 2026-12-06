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
  /** What the sidebar docked (from 768) shows instead of `sidebar`: its narrow form (a rail), in a column `railWidth` wide. The drawer below 768 is `mobileSidebar ?? sidebar`. */
  readonly rail?: Child;
  readonly railWidth?: number | string;
  /** How much further than the sidebar's width the page slides when the drawer is open, in px: none by default. */
  readonly revealGap?: number | string;
  /** The drawer's sidebar sits this far in from the start edge and from the top and bottom, in px (Mention's panel: 4 and 8): the column is that much wider. Under 768 only. */
  readonly navInset?: number | string;
  readonly navInsetBlock?: number | string;
  /** The room the page keeps from the window's edge and from the column, in px (Gemies' 12; Mention's `gutter` 8). */
  readonly paneGap?: number | string;
  /** The docked page is at most this wide, the column and the page centred together (Mention's 620). */
  readonly pageMaxWidth?: number | string;
  /** Whether the page is a card while the drawer is open (radius and a gap above and below: Gemies'); `false` keeps it flat, as Mention's feed layout does. */
  readonly revealFramed?: boolean;
}

const points = (value: number | string | undefined): number => {
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : 0;
};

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
  let hasRail = false;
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
        separateMobile = 'mobileSidebar' in options || 'rail' in options;
        builtForMobile = mobile;
        hasRail = 'rail' in options;
        insert(
          navigation,
          mobile ? (options.mobileSidebar ?? options.sidebar) : hasRail ? options.rail : options.sidebar,
        );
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
    // The drawer's travel, its look while open, and the docked rail: what is the app's to say about the shared reveal.
    shell.style.setProperty('--bl-chat-reveal-gap', `${points(options.revealGap)}px`);
    shell.dataset.revealFlat = String(options.revealFramed === false);
    shell.style.setProperty('--bl-chat-nav-inset', `${points(options.navInset)}px`);
    shell.style.setProperty('--bl-chat-nav-inset-block', `${points(options.navInsetBlock)}px`);
    if ('paneGap' in options) shell.style.setProperty('--bl-chat-pane-gap', `${points(options.paneGap)}px`);
    if ('pageMaxWidth' in options) shell.style.setProperty('--bl-chat-page-max', `${points(options.pageMaxWidth)}px`);
    if ('railWidth' in options) {
      shell.style.setProperty('--bl-chat-dock-width', `${points(options.railWidth)}px`);
      shell.style.setProperty('--bl-chat-dock-min', `${points(options.railWidth)}px`);
    }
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
