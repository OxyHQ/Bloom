import type React from 'react';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import { ModalKeyboard, type ModalKeyboardProps } from '../overlay/ModalKeyboard';
import { isTextEntry } from '../overlay/modal-keyboard';
import { useOverlayLayerContext } from '../overlay/Overlay';
import { isTopmostOverlayLayer } from '../overlay/stack';
import { EdgeScrim } from '../page-header/EdgeScrim';

interface ToolbarProps {
  insets: EdgeInsets;
  name: string;
  caption?: string;
  index: number;
  count: number;
  close: React.ReactNode;
  share: React.ReactNode;
}

/** Keep both actions fixed even when a long translation wraps. The title is
 * painted directly over the reading gradient, with no surface of its own. */
export function GalleryToolbar({
  insets,
  name,
  caption,
  index,
  count,
  close,
  share,
}: ToolbarProps) {
  return (
    <>
      <View
        collapsable={false}
        role="toolbar"
        accessibilityLabel={name}
        pointerEvents="box-none"
        style={[
          styles.toolbar,
          {
            paddingTop: insets.top + 8,
            paddingLeft: insets.left + 12,
            paddingRight: insets.right + 12,
          },
        ]}
      >
        <View style={styles.topShade} aria-hidden pointerEvents="none">
          <EdgeScrim color="#000" opaqueFraction={0.42} />
        </View>
        <View style={styles.action} pointerEvents="box-none">
          {close}
        </View>
        <View pointerEvents="none" style={styles.title} aria-live="polite">
          {count > 1 && caption ? (
            <Text style={styles.caption} numberOfLines={1}>
              {caption}
            </Text>
          ) : null}
          {count > 1 && <Text style={styles.counter}>{`${index + 1} / ${count}`}</Text>}
        </View>
        <View style={styles.action} pointerEvents="box-none">
          {share}
        </View>
      </View>
      {count === 1 && caption ? (
        <View
          pointerEvents="none"
          style={[
            styles.footer,
            {
              paddingLeft: insets.left + 20,
              paddingRight: insets.right + 20,
              paddingBottom: insets.bottom + 20,
            },
          ]}
        >
          <View style={styles.bottomShade} aria-hidden>
            <EdgeScrim color="#000" edge="bottom" opaqueFraction={0.55} />
          </View>
          <Text style={styles.caption} numberOfLines={5}>
            {caption}
          </Text>
        </View>
      ) : null}
    </>
  );
}

/** The modal owns Tab, Escape and restoring the opener. Only the topmost
 * viewer may consume paging keys, including when a menu opens above it. */
export function GalleryKeyboard({
  onPage,
  ...modal
}: ModalKeyboardProps & { onPage: (delta: 1 | -1) => void }) {
  const layer = useOverlayLayerContext();
  useEffect(() => {
    if (typeof document === 'undefined') return;
    function changePage(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        isTextEntry(event.target) ||
        !isTopmostOverlayLayer(layer)
      )
        return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      event.stopPropagation();
      onPage(event.key === 'ArrowLeft' ? -1 : 1);
    }
    document.addEventListener('keydown', changePage);
    return () => document.removeEventListener('keydown', changePage);
  }, [layer, onPage]);
  return <ModalKeyboard {...modal} />;
}

const styles = StyleSheet.create({
  toolbar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 8,
  },
  topShade: { position: 'absolute', left: 0, right: 0, top: 0, bottom: -56, opacity: 0.84 },
  bottomShade: { position: 'absolute', left: 0, right: 0, bottom: 0, top: -64, opacity: 0.84 },
  action: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2 },
  caption: {
    color: '#fff',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    textAlign: 'center',
    maxWidth: 660,
  },
  counter: {
    color: '#fff',
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
});
