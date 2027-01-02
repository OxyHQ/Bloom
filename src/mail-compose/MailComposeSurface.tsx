import { useEffect, useMemo } from 'react';
import { SurfacePaint } from '../surface/SurfacePaint';
import { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
import { useSurfaceLayer } from '../surface/use-surface-layer';
import { StyleSheet, View } from 'react-native';

import { Button } from '../button';
import { ComposerAttachmentStrip } from '../chat-composer/ComposerAttachmentStrip';
import { useDirectionProps } from '../hooks/use-is-rtl';
import { useControllableState } from '../hooks/use-controllable-state';
import { RiAttachment2 } from '../icons/remix/RiAttachment2';
import { RiCloseLine } from '../icons/remix/RiCloseLine';
import { RiDeleteBinLine } from '../icons/remix/RiDeleteBinLine';
import { RiExpandDiagonalSLine } from '../icons/remix/RiExpandDiagonalSLine';
import { RiSendPlaneLine } from '../icons/remix/RiSendPlaneLine';
import { RiSubtractLine } from '../icons/remix/RiSubtractLine';
import { useMessages } from '../locale/messages';
import { resolveMailPaint } from '../mail-list/shared';
import { adoptStyleSheet } from '../styles/adopt-style-sheet';
import {
  SurfaceLevelProvider,
  hairlineOn,
  useSurfaceLevelValue,
  useSurfaceFill,
} from '../styles/surface-levels';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import {
  MAIL_COMPOSE_CSS,
  MAIL_COMPOSE_GEOMETRY,
  MAIL_COMPOSE_STYLE_ID,
  mailComposeStrings,
} from './shared';
import { MAIL_COMPOSE_MESSAGES } from './messages';
import type { MailComposeSurfaceProps } from './types';

/**
 * The frame a message is written in: a title bar, the addressing block, the
 * body, and a footer holding send, attach and discard.
 *
 * TWO VARIANTS, ONE COMPONENT. `docked` is the desktop panel — its own surface,
 * its own hairline, its own radius, and a minimise that collapses it to the
 * title bar. `sheet` is the phone: it draws NO frame at all, because whatever
 * presented it already did.
 *
 * IT IS NOT AN OVERLAY AND IT NEVER POSITIONS ITSELF. There is no
 * `position: fixed` here and no portal. On a phone, mount it as a `Dialog`'s or
 * a `BottomSheet`'s child; on a desktop, park the `docked` panel wherever your
 * shell parks panels. A compose window that placed itself would be a compose
 * window that fights the app's layout in one app out of three, and Bloom
 * already owns exactly one overlay stack — this is not a second one.
 *
 * THE FORMATTING TOOLBAR IS A SLOT AND STAYS ONE. Bloom's rich-text toolbar is
 * `note-editor`'s `NoteEditorToolbar`; a second one grown here would be a
 * second one to keep in step with the first, and this family writes no
 * rich-text engine of its own — `children` is a slot for the same reason.
 *
 * THE ATTACHMENT STRIP IS `chat-composer`'s, imported rather than rebuilt. A
 * pending attachment is a pending attachment: a thumbnail, an upload ring and a
 * remove, with the ring drawn from ONE rounded-rect path helper. Two strips
 * mean two rings that close at different angles.
 */
export function MailComposeSurface({
  variant = 'docked',
  title,
  minimized,
  onMinimizedChange,
  onExpand,
  onClose,
  header,
  children,
  toolbar,
  attachments,
  onAttachmentRemove,
  onAttach,
  onSend,
  sending = false,
  sendDisabled = false,
  onDiscard,
  footer,
  strings,
  accessibilityLabel,
  style,
  testID,
}: MailComposeSurfaceProps) {
  const { messages } = useMessages(MAIL_COMPOSE_MESSAGES);
  const theme = useTheme();
  const parent = useSurfaceFill();
  const parentLevel = useSurfaceLevelValue();
  const layer = useSurfaceLayer();
  useEffect(() => {
    adoptStyleSheet(MAIL_COMPOSE_STYLE_ID, MAIL_COMPOSE_CSS);
  }, []);
  const direction = useDirectionProps();
  const geo = MAIL_COMPOSE_GEOMETRY;
  const docked = variant === 'docked';
  const customFrame = StyleSheet.flatten(style);
  const paintsSurface = docked;
  const customFill = customFrame?.backgroundColor;
  const material = resolveSurfaceMaterial({
    fill: String(customFill ?? (docked ? layer.fill : parent)),
    parentFill: parent,
    parentLevel: layer.parentLevel,
    paint: paintsSurface,
  });
  const { paintFill, publishedFill: fill } = material;
  const paint = useMemo(() => resolveMailPaint(theme, fill), [theme, fill]);
  const text = useMemo(() => mailComposeStrings(strings, messages), [strings, messages]);

  const [collapsed, setCollapsed] = useControllableState<boolean>({
    value: minimized,
    defaultValue: false,
    onChange: onMinimizedChange,
  });
  const folded = docked && collapsed;
  const heading = title ?? text.title;

  const bar = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        height: geo.barHeight,
        paddingInlineStart: geo.paddingHorizontal,
        paddingInlineEnd: 8,
        borderBottomWidth: folded ? 0 : 1,
        borderBottomColor: hairlineOn(theme, fill),
      }}
    >
      <Text
        variant="body-semibold"
        numberOfLines={1}
        style={{ color: paint.text, flex: 1, minWidth: 0 }}
        testID={testID ? `${testID}-title` : undefined}
      >
        {heading}
      </Text>
      {docked && onMinimizedChange !== undefined ? (
        <Button
          appearance="plain"
          tone="neutral"
          iconOnly
          icon={RiSubtractLine}
          size={geo.action}
          accessibilityLabel={text.minimize}
          aria-expanded={!collapsed}
          onPress={() => setCollapsed(!collapsed)}
          testID={testID ? `${testID}-minimize` : undefined}
        />
      ) : null}
      {onExpand === undefined ? null : (
        <Button
          appearance="plain"
          tone="neutral"
          iconOnly
          icon={RiExpandDiagonalSLine}
          size={geo.action}
          accessibilityLabel={text.expand}
          onPress={onExpand}
          testID={testID ? `${testID}-expand` : undefined}
        />
      )}
      {onClose === undefined ? null : (
        <Button
          appearance="plain"
          tone="neutral"
          iconOnly
          icon={RiCloseLine}
          size={geo.action}
          accessibilityLabel={text.close}
          onPress={onClose}
          testID={testID ? `${testID}-close` : undefined}
        />
      )}
    </View>
  );

  // A reply in a thread has no bounded height. Use the editor's natural
  // basis there, and let the same body shrink to the available space in a
  // full-screen sheet. The surrounding thread or editor owns scrolling.
  const flexible = { flexGrow: 1, flexShrink: 1, minHeight: 0, minWidth: 0 };
  const body = (
    <>
      {header}
      <View style={flexible} testID={testID ? `${testID}-body` : undefined}>
        {children}
      </View>
      {(attachments ?? []).length > 0 ? (
        <ComposerAttachmentStrip
          attachments={attachments ?? []}
          onRemove={onAttachmentRemove}
          testID={testID ? `${testID}-attachments` : undefined}
        />
      ) : null}
      {toolbar === undefined ? null : (
        <View
          style={{ borderTopWidth: 1, borderTopColor: hairlineOn(theme, fill) }}
          testID={testID ? `${testID}-toolbar` : undefined}
        >
          {toolbar}
        </View>
      )}
      <View
        testID={testID ? `${testID}-footer` : undefined}
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          paddingTop: 10,
          paddingBottom: 10,
          paddingLeft: geo.paddingHorizontal,
          paddingRight: geo.paddingHorizontal,
          borderTopWidth: 1,
          borderTopColor: hairlineOn(theme, fill),
        }}
      >
        {onSend === undefined ? null : (
          <Button
            size="sm"
            icon={RiSendPlaneLine}
            disabled={sending || sendDisabled}
            onPress={onSend}
            testID={testID ? `${testID}-send` : undefined}
            tone="accent"
            appearance="solid"
          >
            {sending ? text.sending : text.send}
          </Button>
        )}
        {onAttach === undefined ? null : (
          <Button
            appearance="plain"
            tone="neutral"
            iconOnly
            icon={RiAttachment2}
            size={geo.action}
            iconSize={geo.actionGlyph}
            accessibilityLabel={text.attach}
            onPress={onAttach}
            testID={testID ? `${testID}-attach` : undefined}
          />
        )}
        {footer === undefined && onDiscard === undefined ? null : (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              flexGrow: 1,
              flexWrap: 'wrap',
              gap: 8,
              maxWidth: '100%',
            }}
          >
            {footer}
            {onDiscard === undefined ? null : (
              <Button
                appearance="plain"
                tone="neutral"
                iconOnly
                style={{ marginInlineStart: 'auto' }}
                icon={RiDeleteBinLine}
                size={geo.action}
                iconSize={geo.actionGlyph}
                accessibilityLabel={text.discard}
                onPress={onDiscard}
                testID={testID ? `${testID}-discard` : undefined}
              />
            )}
          </View>
        )}
      </View>
    </>
  );

  return (
    <SurfaceLevelProvider level={docked ? layer.level : parentLevel} fill={fill}>
      <View
        {...direction}
        accessibilityLabel={accessibilityLabel ?? heading}
        style={[
          docked
            ? {
                backgroundColor: paintsSurface ? 'transparent' : fill,
                borderWidth: 1,
                borderColor: hairlineOn(theme, fill),
                borderRadius: geo.radius,
                overflow: 'hidden',
              }
            : flexible,
          style,
          {
            backgroundColor: docked ? 'transparent' : customFill == null ? 'transparent' : fill,
            ...material.vars,
          },
        ]}
        testID={testID}
      >
        {paintsSurface ? (
          <SurfacePaint fill={paintFill} radius={customFrame?.borderRadius ?? geo.radius} />
        ) : null}
        {bar}
        {folded ? null : body}
      </View>
    </SurfaceLevelProvider>
  );
}
