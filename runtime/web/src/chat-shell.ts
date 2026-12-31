import { bind, doc, el, insert, type Child } from './core';
import { pinFrame } from './card-frame';
import type { BloomElement } from './nodes';
import { pageFlag } from './marks';
import { restoreFocus, tabbablesWithin } from './overlay';
import { context, effect, onCleanup, root, untrack, $v, type Value } from './reactive';

/** The normal width threshold. A split workspace may still require the drawer. */
export const DOCKED_MIN_WIDTH = 768;

interface ChatShellSlots {
  readonly sidebar: Child;
  /** A host that measures its own rail keeps the drawer while showing one pane. */
  readonly drawerOnly?: boolean;
  readonly mobileSidebar?: Child;
  /** The docked sidebar is folded to `collapsedSidebarWidth` (the narrow window's drawer has `navOpen` instead). */
  readonly sidebarCollapsed?: boolean;
  /** What a folded sidebar leaves of the column, in px: none by default. */
  readonly collapsedSidebarWidth?: number | string;
  /** What the sidebar docked (from 768) shows instead of `sidebar`: its narrow form (a rail), in a column `railWidth` wide. The drawer below 768 is `mobileSidebar ?? sidebar`. */
  readonly rail?: Child;
  readonly railWidth?: number | string;
  /** The room the docked page (from 768) keeps from the window's edge and from the column, in px (Gemies' 12; Mention's `gutter` 8). The compact window's drawer is the same in every app and has no such number. */
  readonly paneGap?: number | string;
  /** The docked page is at most this wide, the column and the page centred together (Mention's 620). */
  readonly pageMaxWidth?: number | string;
  /**
   * The page is the window's own colour, not a card (a flat shell's: BloomUI's `AppShell(presentation: .flat)`, accounts' plain columns): what
   * it shows and what the views on it take as their surface. By default it is the card Gemies' pane is (`--bl-panel-body`).
   */
  readonly plain?: boolean;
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
          mobile
            ? (options.mobileSidebar ?? options.sidebar)
            : hasRail
              ? options.rail
              : options.sidebar,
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
  const wide = window.matchMedia(`(min-width: ${DOCKED_MIN_WIDTH}px)`);
  let drawerOnly = false;
  let docked = false;
  let open = false;
  let close = () => {};
  let trigger: Element | null = null;
  let collapsed = false;
  let railed = false;
  const sync = () => {
    // Focus, mounted content, geometry and safe area must use one decision.
    docked = wide.matches && !drawerOnly;
    const modal = !docked && open;
    shell.toggleAttribute('data-sidebar-docked', docked);
    if (docked || open) showSidebar(!docked);
    else if (separateMobile && !builtForMobile) removeSidebar();
    navigation.inert = docked ? collapsed && !railed : !open;
    pane.inert = modal;
    shell.dataset.open = String(modal);
    // The page under an open drawer does not scroll (`nodes.css`): the page says the drawer is open.
    pageFlag('bl-drawer-open', shell, modal);
    if (modal && !trigger) {
      trigger = doc().activeElement;
      navigation.focus({ preventScroll: true });
    } else if (!modal && trigger) {
      restoreFocus(trigger, navigation);
      trigger = null;
    }
  };
  navigation.addEventListener('keydown', (event) => {
    if (!open || docked || event.defaultPrevented) return;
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
  // A docked sidebar folds: its column shrinks to `collapsedSidebarWidth` (animated) and the panel takes the room. Folded to nothing, what it
  // holds is out of the tab order and the accessibility tree until it is unfolded; folded to a width, it is the sidebar's rail and stays.
  effect(() => {
    const options = $v(slots);
    drawerOnly = !!options.drawerOnly;
    collapsed = !!options.sidebarCollapsed;
    shell.dataset.collapsed = String(collapsed);
    // A flat shell's page is the window's colour (`nodes.css`, `.bl-chat-shell[data-plain]`), the same in every state of the drawer.
    shell.toggleAttribute('data-plain', !!options.plain);
    pane.classList.toggle('bl-surface', !options.plain);
    // What is the app's to say: the docked page and rail (from 768). The compact window's drawer takes no number: it is drawn the same in every app (`nodes.css`).
    if ('paneGap' in options)
      shell.style.setProperty('--bl-chat-pane-gap', `${points(options.paneGap)}px`);
    if ('pageMaxWidth' in options)
      shell.style.setProperty('--bl-chat-page-max', `${points(options.pageMaxWidth)}px`);
    if ('railWidth' in options) {
      shell.style.setProperty('--bl-chat-dock-width', `${points(options.railWidth)}px`);
      shell.style.setProperty('--bl-chat-dock-min', `${points(options.railWidth)}px`);
    }
    const width = options.collapsedSidebarWidth;
    const px = typeof width === 'number' ? width : Number.parseFloat(String(width ?? ''));
    shell.style.setProperty('--bl-chat-collapsed-width', `${Number.isFinite(px) ? px : 0}px`);
    // Folded to a width of its own, the sidebar is its rail (BloomUI's `Sidebar` collapsed): it stays in sight and in reach, in that width.
    railed = collapsed && Number.isFinite(px) && px > 0;
    shell.dataset.rail = String(railed);
    untrack(sync);
  });
  shield.addEventListener('click', () => close());
  wide.addEventListener('change', sync);
  onCleanup(() => {
    wide.removeEventListener('change', sync);
    removeSidebar();
    pageFlag('bl-drawer-open', shell, false);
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
