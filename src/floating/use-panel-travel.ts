import { useLayoutEffect, useRef } from 'react';

import type { DropdownPlacement } from '../overlay/dropdown-placement';
import type { FloatingAnchor } from './types';

interface Flight {
  node: HTMLElement;
  placement: DropdownPlacement;
  anchor: FloatingAnchor;
  animation?: Animation;
}

/**
 * The resolver has placed the original node at its destination. Animate the
 * inverse delta on CSS translate, independently of the enter/exit transform.
 * A quick reversal starts where the previous flight is actually visible.
 */
export function usePanelTravel(
  node: HTMLElement | null,
  placement: DropdownPlacement | null,
  anchor: FloatingAnchor | null,
) {
  const flight = useRef<Flight | null>(null);
  useLayoutEffect(() => {
    const last = flight.current;
    if (!node?.animate || !placement || !anchor) {
      last?.animation?.cancel();
      flight.current = null;
      return;
    }
    // The anchor is published a layout pass before the matching placement.
    if (last?.node === node && last.placement === placement) return;
    const next: Flight = { node, placement, anchor };
    flight.current = next;
    if (!last || last.node !== node || last.anchor === anchor) {
      last?.animation?.cancel();
      return;
    }
    let dx = last.placement.left - placement.left;
    let dy = last.placement.top - placement.top;
    if (last.animation?.playState === 'running') {
      const visible = node.getBoundingClientRect();
      last.animation.cancel();
      const destination = node.getBoundingClientRect();
      dx += visible.left - destination.left;
      dy += visible.top - destination.top;
    }
    if (!dx && !dy) return;
    next.animation = node.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], {
      duration: 180,
      easing: 'ease-out',
    });
  }, [node, placement, anchor]);

  useLayoutEffect(
    () => () => {
      flight.current?.animation?.cancel();
      flight.current = null;
    },
    [],
  );
}
