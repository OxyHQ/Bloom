import type React from 'react';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import { ModalKeyboard, type ModalKeyboardProps } from '../overlay/ModalKeyboard';
import { isTextEntry } from '../overlay/modal-keyboard';
import { useOverlayLayerContext } from '../overlay/Overlay';
import { isTopmostOverlayLayer } from '../overlay/stack';
import { PageHeader } from '../page-header/PageHeader';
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

// OverlayRoot owns a fresh ScreenScope. The viewer can use the same floating
// toolbar as a media detail without claiming the presenting screen's top inset.
export function GalleryToolbar({
  insets,
  name,
  caption,
  index,
  count,
  close,
  share,
}: ToolbarProps) {
  const position = count > 1 ? `${index + 1} / ${count}` : undefined;
  return (
    <>
      <View
        collapsable={false}
        role="toolbar"
        accessibilityLabel={name}
        pointerEvents="box-none"
        style={[styles.toolbar, { paddingLeft: insets.left, paddingRight: insets.right }]}
      >
        <PageHeader
          testID="bloom-media-gallery-header"
          presentation="floating"
          tone="onImage"
          scrim="always"
          sticky={false}
          safeArea
          onBack={null}
          leading={close}
          actions={share}
          titleAlign="center"
          title={position && caption ? caption : position}
          subtitle={position && caption ? position : undefined}
        />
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
  toolbar: { position: 'absolute', top: 0, left: 0, right: 0 },
  bottomShade: { position: 'absolute', left: 0, right: 0, bottom: 0, top: -64, opacity: 0.84 },
  caption: {
    color: '#fff',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    textAlign: 'center',
    maxWidth: 660,
  },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
});
