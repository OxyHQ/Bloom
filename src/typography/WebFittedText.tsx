import { useLayoutEffect, useRef, type ComponentRef } from 'react';
import { StyleSheet, Text, type TextProps } from 'react-native';

type Fragment = Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>;

/** Links, emphasis and bidi runs can contribute several fragments to the same painted line. */
export function longestWrappedLine(rects: Iterable<Fragment>): number | undefined {
  const fragments = Array.from(rects).filter((r) => r.right > r.left && r.bottom > r.top);
  fragments.sort((a, b) => a.top + a.bottom - (b.top + b.bottom));
  let lines = 0;
  let width = 0;
  let middle = -Infinity;
  let left = 0;
  let right = 0;
  for (const rect of fragments) {
    const center = (rect.top + rect.bottom) / 2;
    if (center - middle > (rect.bottom - rect.top) / 2) {
      lines++;
      middle = center;
      left = rect.left;
      right = rect.right;
    } else {
      left = Math.min(left, rect.left);
      right = Math.max(right, rect.right);
    }
    width = Math.max(width, right - left);
  }
  return lines > 1 ? width : undefined;
}

/** A pre-wrapped trailing space can have a rect of its own beyond the last
 * word. Keep spaces between words and authored indentation, omit hanging
 * spaces at the soft edge. Inline boxes (for example code padding) still count.
 */
function wrappedParagraphWidth(el: HTMLElement, range: Range): number | undefined {
  range.selectNodeContents(el);
  const full = longestWrappedLine(Array.from(range.getClientRects()));
  if (full === undefined) return;
  const fragments: DOMRect[] = [];
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let startsLine = true;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.textContent ?? '';
    for (const word of value.matchAll(/^[^\S\r\n]+(?=\S)|\S+/gmu)) {
      if (word.index === 0 && !startsLine && /^\s+$/u.test(word[0])) continue;
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      fragments.push(...Array.from(range.getClientRects()));
    }
    if (value) startsLine = /[\r\n]$/u.test(value);
  }
  for (const inline of Array.from(el.querySelectorAll('img,svg,code'))) {
    fragments.push(...Array.from(inline.getClientRects()));
  }
  return longestWrappedLine(fragments) ?? full;
}

// Reopen all affected paragraphs before reading any line boxes. A panel
// resize or a webfont arriving can invalidate a whole visible conversation.
const mounted = new Set<HTMLElement>();
const pending = new Set<HTMLElement>();
let frame: number | undefined;
let layoutScheduled = false;
function flush() {
  frame = undefined;
  const elements = [...pending];
  pending.clear();
  for (const el of elements) el.style.removeProperty('width');
  const widths = elements.map((el) => {
    const range = el.ownerDocument.createRange();
    if (typeof range.getClientRects !== 'function') return undefined;
    const width = wrappedParagraphWidth(el, range);
    if (width === undefined) return undefined;
    // Round outwards: rounding down can push the last glyph onto an extra line.
    const view = el.ownerDocument.defaultView;
    if (!view) return undefined;
    const scale = view.devicePixelRatio || 1;
    const css = view.getComputedStyle(el);
    const horizontalInsets = [
      css.paddingLeft,
      css.paddingRight,
      css.borderLeftWidth,
      css.borderRightWidth,
    ].reduce((sum, px) => sum + (parseFloat(px) || 0), 0);
    // Range rectangles are viewport pixels. During an arrival animation a
    // transformed ancestor scales them, but a CSS width is in layout pixels.
    const visualWidth = el.getBoundingClientRect().width;
    const usedWidth = parseFloat(css.width);
    const layoutWidth =
      Number.isFinite(usedWidth) && usedWidth > 0
        ? usedWidth + (css.boxSizing === 'content-box' ? horizontalInsets : 0)
        : visualWidth;
    if (visualWidth <= 0 || layoutWidth <= 0) return undefined;
    const contentWidth = width * (layoutWidth / visualWidth);
    const fitted = Math.ceil((contentWidth + horizontalInsets) * scale) / scale;
    if (fitted >= layoutWidth) return undefined;
    return css.boxSizing === 'content-box' ? fitted - horizontalInsets : fitted;
  });
  elements.forEach((el, i) => {
    if (widths[i] !== undefined) el.style.width = `${widths[i]}px`;
  });
}
// Layout effects from the same React commit share one read/write batch before
// the first paint. An rAF alone can leave a just-mounted message at its maximum
// width for one visible frame when React commits during an animation frame.
function scheduleLayout(el: HTMLElement) {
  pending.add(el);
  if (layoutScheduled) return;
  layoutScheduled = true;
  queueMicrotask(() => {
    layoutScheduled = false;
    if (!pending.size) return;
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    flush();
  });
}
function refreshAll() {
  mounted.forEach((el) => pending.add(el));
  frame ??= window.requestAnimationFrame(flush);
}

export function WebFittedText({
  constraintWidth,
  children,
  ...props
}: TextProps & { constraintWidth: number }) {
  const ref = useRef<ComponentRef<typeof Text>>(null);
  useLayoutEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (
      !el ||
      typeof el.getBoundingClientRect !== 'function' ||
      typeof window.requestAnimationFrame !== 'function'
    )
      return;
    if (mounted.size === 0) {
      window.addEventListener('resize', refreshAll);
      document.fonts?.addEventListener?.('loadingdone', refreshAll);
    }
    mounted.add(el);
    return () => {
      pending.delete(el);
      mounted.delete(el);
      el.style.removeProperty('width');
      if (mounted.size === 0) {
        window.removeEventListener('resize', refreshAll);
        document.fonts?.removeEventListener?.('loadingdone', refreshAll);
        if (frame !== undefined) window.cancelAnimationFrame(frame);
        frame = undefined;
      }
    };
  }, []);
  const style = StyleSheet.flatten(props.style);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Each dependency invalidates the measured line breaks.
  useLayoutEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (el && mounted.has(el)) scheduleLayout(el);
  }, [
    constraintWidth,
    children,
    style?.fontFamily,
    style?.fontSize,
    style?.fontWeight,
    style?.fontStyle,
    style?.letterSpacing,
    style?.textTransform,
    style?.lineHeight,
    style?.paddingHorizontal,
    style?.paddingLeft,
    style?.paddingRight,
    style?.padding,
  ]);
  return (
    <Text {...props} ref={ref} style={[{ maxWidth: '100%' }, props.style]}>
      {children}
    </Text>
  );
}
