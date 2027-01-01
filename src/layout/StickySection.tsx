import React, { type ComponentRef, useCallback, useEffect, useRef } from 'react';
import { Platform, View, type ViewProps } from 'react-native';
import { useSurfaceFill } from '../styles/surface-levels';
import { Z_INDEX } from '../styles/z-index';
import {
  WEB_POSITION_STICKY,
  webSurfaceStickyTopPlus,
  type WebCssStyle,
} from '../styles/web-view-style';
import { useHeaderDockContext } from './header-dock';
import { useTopEdgeInset } from './top-edge';

export interface StickySectionProps extends ViewProps {
  /** Native: this sticky child's Y in the list content, measured by its owner. */
  offset?: number;
}

/** One docking section. Native lists retain ownership of stickyHeaderIndices. */
export function StickySection({ children, offset, style, onLayout, ...props }: StickySectionProps) {
  const dock = useHeaderDockContext();
  const top = useTopEdgeInset();
  const fill = useSurfaceFill();
  const marker = useRef<ComponentRef<typeof View>>(null);
  const section = useRef<ComponentRef<typeof View>>(null);
  const owner = useRef({});
  const collapsed = useRef(false);
  const release = useCallback(() => {
    if (!dock?.targets.current.delete(owner.current)) return;
    // A virtualized list can have a sticky clone and an original. Keep the
    // remaining target when either one collapses or leaves the viewport.
    let remaining = Number.POSITIVE_INFINITY;
    for (const target of dock.targets.current.values()) remaining = target;
    dock.sectionOffset.value = remaining;
  }, [dock]);
  const measure = useCallback(() => {
    if (!dock) return;
    if (Platform.OS !== 'web') {
      if (collapsed.current || offset === undefined) {
        release();
        return;
      }
      dock.targets.current.set(owner.current, offset);
      dock.sectionOffset.value = offset;
      return;
    }
    const anchor = marker.current as unknown as HTMLElement | null;
    const sticky = section.current as unknown as HTMLElement | null;
    if (!anchor?.getBoundingClientRect || !sticky) return;
    // A collapsed section may stay mounted to animate its height. Its marker
    // still has a position, but there is no strip to join to the header.
    if (sticky.getBoundingClientRect().height === 0) {
      release();
      return;
    }
    // The zero-height marker remains in normal flow while the section sticks.
    // Its coordinate is measured against the actual scrolling viewport.
    let viewportTop = 0;
    for (let parent = anchor.parentElement; parent; parent = parent.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) {
        viewportTop = parent.getBoundingClientRect().top + parent.clientTop;
        break;
      }
    }
    const stickyTop = Number.parseFloat(getComputedStyle(sticky).top) || top;
    const measuredOffset =
      anchor.getBoundingClientRect().top - viewportTop + dock.scrollY.value - stickyTop + top;
    dock.targets.current.set(owner.current, measuredOffset);
    dock.sectionOffset.value = measuredOffset;
  }, [dock, offset, top, release]);
  useEffect(() => {
    measure();
    if (Platform.OS !== 'web') return;
    const anchor = marker.current as unknown as HTMLElement | null;
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    if (section.current) observer?.observe(section.current as unknown as HTMLElement);
    // Ancestor size changes cover delayed hero images/fonts without a scroll listener.
    for (let element = anchor?.parentElement; element; element = element.parentElement)
      observer?.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);
  useEffect(() => release, [release]);
  const stickyStyle: WebCssStyle =
    Platform.OS === 'web'
      ? { position: WEB_POSITION_STICKY, top: webSurfaceStickyTopPlus(top), zIndex: Z_INDEX.raised }
      : { zIndex: Z_INDEX.raised };
  return (
    <>
      {Platform.OS === 'web' && <View ref={marker} pointerEvents="none" style={{ height: 0 }} />}
      <View
        {...props}
        ref={section}
        onLayout={(event) => {
          collapsed.current = event.nativeEvent.layout.height === 0;
          measure();
          onLayout?.(event);
        }}
        style={[stickyStyle, { backgroundColor: fill }, style]}
      >
        {children}
      </View>
    </>
  );
}
