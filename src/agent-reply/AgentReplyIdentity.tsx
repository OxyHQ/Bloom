import { IS_WEB } from '../styles/platform';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { AgentAvatar } from '../agent-avatar';
import { ThinkingLabel } from '../agent-thinking/ThinkingLabel';
import { ThinkingReasoning } from '../agent-thinking/ThinkingReasoning';
import { RiArrowDownSLine } from '../icons/remix/RiArrowDownSLine';
import { useIsRtl } from '../hooks/use-is-rtl';
import { formatMessage, useMessages } from '../locale/messages';
import { webDataSet } from '../styles/web-data';
import { createTokenStyles } from '../theme/color-tokens';
import { useTheme } from '../theme/use-theme';
import { Text, TYPE_SCALE } from '../typography';
import { AGENT_REPLY_MESSAGES } from './messages';
import type { AgentReplyIdentityProps } from './types';
import { useAgentReplyWebCss } from './web-css';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

const AnimatedView = Animated.createAnimatedComponent(View);

const useStyles = createTokenStyles((t) => ({
  // The row's text is the body-2 medium line, in the secondary text colour.
  row: {
    marginBlock: 4,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 500,
    color: t.mutedForeground,
    // The web's line height is a ratio its text inherits (`web-css.ts`).
    ...Platform.select({ web: {}, default: { lineHeight: 18 } }),
  },
}));

const identityHook = webDataSet({ bloomAgentReplyIdentity: '', bloomAvatarPointerRegion: '' });

/**
 * Who answered, under their reply: the agent's 3D avatar and name. While the agent works the
 * avatar grows, plays its working animation, and the name gives way to "Thinking…" — and, given
 * its `reasoning`, to a disclosure of it. It is the one component of a thinking agent: the avatar,
 * the status and the reasoning, which settle into the avatar and name under the reply.
 */
export function AgentReplyIdentity({
  character,
  name,
  thinking = false,
  workingKey,
  reasoning,
  avatarHidden = false,
  avatarRef,
  onPress,
  pressLabel,
}: AgentReplyIdentityProps) {
  const { messages } = useMessages(AGENT_REPLY_MESSAGES);
  const { colors } = useTheme();
  const themed = useStyles();
  useAgentReplyWebCss();
  const reduced = usePrefersReducedMotion();
  const rtl = useIsRtl();
  // Fixed on the first render: a reply that is already thinking starts its working animation
  // once, and a finished one never does.
  const [initialWorkingKey] = useState(() =>
    thinking
      ? (workingKey ?? name)
          .split('')
          .reduce((key, char) => (key * 31 + char.charCodeAt(0)) >>> 0, 0)
      : undefined,
  );
  const progress = useSharedValue(thinking ? 1 : 0);
  useEffect(() => {
    progress.value = withTiming(thinking ? 1 : 0, {
      duration: reduced ? 0 : 380,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
  }, [thinking, reduced, progress]);
  const avatar = useAnimatedStyle(
    () => ({
      width: 20 + 12 * progress.value,
      height: 20 + 12 * progress.value,
      opacity: avatarHidden ? 0 : 1,
    }),
    IS_WEB ? [progress, avatarHidden] : undefined,
  );
  const art = useAnimatedStyle(
    () => ({ transform: [{ scale: 0.625 + 0.375 * progress.value }] }),
    IS_WEB ? [progress] : undefined,
  );
  const nameStyle = useAnimatedStyle(
    () => ({
      opacity: 1 - progress.value,
      transform: [{ translateX: 4 * progress.value }],
    }),
    IS_WEB ? [progress] : undefined,
  );
  const status = useAnimatedStyle(
    () => ({ opacity: progress.value }),
    IS_WEB ? [progress] : undefined,
  );
  // While it thinks with a reasoning to show, pressing the row folds and unfolds it.
  const folds = thinking && reasoning != null;
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (thinking) setOpen(true);
  }, [thinking]);
  const actionable = folds || onPress !== undefined;
  // The reasoning stays while it folds shut after the reply starts, so the body shrinks with its
  // content instead of vanishing from under the animation.
  const [lastReasoning, setLastReasoning] = useState<ReactNode>(null);
  useEffect(() => {
    if (reasoning != null) setLastReasoning(reasoning);
  }, [reasoning]);
  const shownReasoning = reasoning ?? lastReasoning;
  const row = (
    <Pressable
      {...identityHook}
      accessibilityRole={actionable ? 'button' : undefined}
      accessibilityLabel={
        thinking ? formatMessage(messages.agentThinking, name) : (pressLabel ?? name)
      }
      aria-expanded={folds ? open : undefined}
      disabled={!actionable}
      onPress={folds ? () => setOpen((current) => !current) : onPress}
      style={themed.row}
    >
      <AnimatedView
        ref={avatarRef}
        collapsable={false}
        style={[{ position: 'relative', flexShrink: 0 }, avatar]}
      >
        <AnimatedView
          style={[
            {
              position: 'absolute',
              insetInlineStart: 0,
              top: 0,
              width: 32,
              height: 32,
              transformOrigin: rtl ? 'top right' : 'top left',
            },
            art,
          ]}
        >
          <AgentAvatar
            character={character}
            size={32}
            workingKey={avatarHidden ? undefined : initialWorkingKey}
            workingCycles={2}
            label={name}
          />
        </AnimatedView>
      </AnimatedView>
      <View style={{ opacity: avatarHidden ? 0 : 1 }}>
        <AnimatedView
          aria-hidden={!thinking}
          role={thinking ? 'status' : undefined}
          aria-live={thinking ? 'polite' : undefined}
          style={status}
        >
          <ThinkingLabel variant="body-2-medium" color={colors.textSecondary}>
            {messages.thinking}
          </ThinkingLabel>
        </AnimatedView>
        <AnimatedView
          aria-hidden={thinking}
          style={[{ marginTop: -TYPE_SCALE['body-2-medium'].lineHeight }, nameStyle]}
        >
          <Text variant="body-2-medium" style={{ color: colors.textSecondary }}>
            {name}
          </Text>
        </AnimatedView>
      </View>
      {folds ? (
        <AnimatedView aria-hidden style={status}>
          <RiArrowDownSLine
            width={16}
            height={16}
            fill={colors.textTertiary}
            style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
          />
        </AnimatedView>
      ) : null}
    </Pressable>
  );
  return shownReasoning == null ? (
    row
  ) : (
    <View style={{ minWidth: 0, flexShrink: 1 }}>
      {row}
      <ThinkingReasoning open={folds && open}>{shownReasoning}</ThinkingReasoning>
    </View>
  );
}
