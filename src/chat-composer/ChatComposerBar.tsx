import { createContext, type ReactNode } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { resolveButtonRamps } from '../button/shared';
import { ComposerActionSlot } from './ComposerActionSlot';
import { innerGap, outerGap } from './composer-bar.generated';
import { dataHook } from '../styles/data-hook';
import { ComposerPlate } from '../composer-loader/ComposerPlate';
import { Surface } from '../surface/Surface';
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
  plateSurface = Surface,
  ...props
}: ViewProps & {
  plateSurface?: typeof Surface;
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
  const radius = separatedControls ? CHAT_FIELD_RADIUS : BAR_RADIUS;
  const custom = StyleSheet.flatten(style);
  const fill =
    typeof custom?.backgroundColor === 'string'
      ? custom.backgroundColor
      : disabled
        ? theme.colors.backgroundSecondary
        : undefined;
  const bar: WebCssStyle = {
    flexDirection: 'column',
    justifyContent: 'flex-end',
    minHeight: separatedControls ? CHAT_DISC_SIZE : CONTROL_SIZE + BAR_PADDING * 2,
    borderRadius: radius,
    ...(separatedControls
      ? { paddingHorizontal: CHAT_INSET }
      : { padding: BAR_PADDING, borderWidth: 1, borderColor: 'transparent' }),
    '--bloom-chat-composer-ring': resolveButtonRamps(theme).accent[500],
  };
  const capsule = (
    <View
      {...(separatedControls
        ? dataHook('bloomChatComposerCapsule')
        : { ...props, ...dataHook('bloomChatComposerBar') })}
      style={[bar, style, surface && { backgroundColor: 'transparent' }]}
    >
      {surface && !renderSurface ? (
        <ComposerPlate
          surface={plateSurface}
          radius={typeof custom?.borderRadius === 'number' ? custom.borderRadius : radius}
          fill={fill}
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
  if (!separatedControls) return renderSurface ? renderSurface(capsule, radius) : capsule;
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
