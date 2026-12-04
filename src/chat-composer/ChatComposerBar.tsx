import { createContext, type ReactNode } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { resolveButtonRamps } from '../button/shared';
import { ComposerActionSlot } from './ComposerActionSlot';
import { innerGap, outerGap } from './composer-bar.generated';
import { dataHook } from '../styles/data-hook';
import { hairlineOn } from '../styles/surface-levels';
import type { WebCssStyle } from '../styles/web-view-style';
import { useTheme } from '../theme/use-theme';

import {
  BAR_PADDING,
  BAR_RADIUS,
  CHAT_DISC_SIZE,
  CHAT_FIELD_RADIUS,
  CHAT_INSET,
  CONTROL_SIZE,
} from './bar-layout';

/** A banner in this slot is part of the same material as the input below it. */
export const ComposerReplyInset = createContext(false);

/** Center the paint and hit area of any control on the last input row. */
export function ChatComposerControl({
  children,
  separated = true,
}: {
  children?: ReactNode;
  separated?: boolean;
}) {
  if (children == null || !separated) return <>{children}</>;
  return <View style={styles.control}>{children}</View>;
}

/** Shared messaging surface. The field stays in the same row as quotes appear and disappear. */
export function ChatComposerBar({
  disabled = false,
  surface = true,
  children,
  replyPreview,
  style,
  separatedControls = false,
  leadingControl,
  innerAction,
  trailingControl,
  renderSurface,
  ...props
}: ViewProps & {
  disabled?: boolean;
  surface?: boolean;
  replyPreview?: ReactNode;
  separatedControls?: boolean;
  leadingControl?: ReactNode;
  innerAction?: ReactNode;
  trailingControl?: ReactNode;
  renderSurface?: (content: ReactNode, radius: number) => ReactNode;
}) {
  const theme = useTheme();
  const fill = theme.colors.card;
  const bar: WebCssStyle = {
    flexDirection: 'column',
    justifyContent: 'flex-end',
    minHeight: separatedControls ? CHAT_DISC_SIZE : CONTROL_SIZE + BAR_PADDING * 2,
    borderRadius: separatedControls ? CHAT_FIELD_RADIUS : BAR_RADIUS,
    // A disabled field changes its fill; its buttons already dim themselves.
    backgroundColor: surface ? (disabled ? theme.colors.backgroundSecondary : fill) : 'transparent',
    ...(separatedControls
      ? { paddingHorizontal: CHAT_INSET }
      : {
          padding: BAR_PADDING,
          borderWidth: 1,
          borderColor: surface ? hairlineOn(theme, fill) : 'transparent',
        }),
    '--bloom-chat-composer-ring': resolveButtonRamps(theme).accent[500],
  };
  const capsule = (
    <View
      {...(separatedControls
        ? dataHook('bloomChatComposerCapsule')
        : { ...props, ...dataHook('bloomChatComposerBar') })}
      style={[bar, style]}
    >
      {separatedControls && surface ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: StyleSheet.flatten(style)?.borderRadius ?? CHAT_FIELD_RADIUS,
              borderWidth: 1,
              borderColor: hairlineOn(theme, fill),
            },
          ]}
        />
      ) : null}
      {replyPreview != null ? (
        <View
          style={{ maxWidth: 480, marginTop: separatedControls ? CHAT_INSET : 0, marginBottom: 3 }}
        >
          <ComposerReplyInset.Provider value>{replyPreview}</ComposerReplyInset.Provider>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: innerGap }}>
        {children}
        {separatedControls ? (
          <ComposerActionSlot placement="inside">
            {innerAction != null ? <ChatComposerControl>{innerAction}</ChatComposerControl> : null}
          </ComposerActionSlot>
        ) : null}
      </View>
    </View>
  );
  if (!separatedControls) return capsule;
  return (
    <View
      {...props}
      {...dataHook('bloomChatComposerBar')}
      style={{ flexDirection: 'row', alignItems: 'flex-end', gap: outerGap }}
    >
      {leadingControl}
      <View style={{ flex: 1, minWidth: 0 }}>
        {renderSurface ? renderSurface(capsule, CHAT_FIELD_RADIUS) : capsule}
      </View>
      <ComposerActionSlot placement="outside">{trailingControl}</ComposerActionSlot>
    </View>
  );
}

const styles = StyleSheet.create({
  control: {
    alignSelf: 'flex-end',
    justifyContent: 'center',
    minHeight: CHAT_DISC_SIZE,
    flexShrink: 0,
  },
});
