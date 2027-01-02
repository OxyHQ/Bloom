import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../button';
import { handleRovingKeyDown, useRovingTabIndex } from '../hooks/roving-focus';
import { useNativeRovingGroup } from '../hooks/use-native-roving-group';
import { useIsRtl } from '../hooks/use-is-rtl';
import { IS_WEB } from '../styles/platform';
import { RiAddLine } from '../icons/remix/RiAddLine';
import { RiChat3Line } from '../icons/remix/RiChat3Line';
import { RiCheckLine } from '../icons/remix/RiCheckLine';
import { RiLayoutGridLine } from '../icons/remix/RiLayoutGridLine';
import { RiMusic2Line } from '../icons/remix/RiMusic2Line';
import { RiNotification3Line } from '../icons/remix/RiNotification3Line';
import { formatNumber, formatPercent } from '../locale/format-number';
import { useMessages } from '../locale/messages';
import { MESSAGE_MEDIA_MESSAGES } from '../message-media/messages';
import { pollPercentages } from '../message-media/shared';
import { Slider } from '../slider/Slider';
import { Text } from '../typography';
import {
  ink,
  mono,
  paper,
  quiet,
  wash,
  STORY_STICKER_WIDTH,
  storyCountdown,
  useStickerLabels,
  useStickerPaint,
} from './story-sticker';
import type { StoryStickerLabels, StoryStickerProps } from './story-sticker-types';

type CardProps = StoryStickerProps & { accent: string; l: StoryStickerLabels };

function Title({ children }: { children?: string }) {
  return children ? (
    <Text numberOfLines={3} style={styles.title}>
      {children}
    </Text>
  ) : null;
}

function Responses({ layer, interactive, own, state, onResponses, busy, accent, l }: CardProps) {
  const chain = layer.kind === 'add_yours';
  if (!interactive || (!own && !chain) || !onResponses) return null;
  const count = state?.responders;
  const label =
    chain && count !== undefined && count > 0 ? l.participants(count) : l.responses(count);
  return (
    <Button
      testID="story-responses"
      size="sm"
      material="flat"
      appearance="plain"
      style={{ color: accent, maxWidth: '100%' }}
      disabled={busy}
      onPress={onResponses}
    >
      {label}
    </Button>
  );
}

const POLL_OPTION = '[role="radio"]';
const POLL_GROUP = '[role="radiogroup"]';
function pollKey(
  event: Parameters<typeof handleRovingKeyDown>[0] & {
    repeat?: boolean;
    isComposing?: boolean;
    defaultPrevented?: boolean;
  },
) {
  // Arrowing through the options must never cast a one-shot vote.
  if (event.defaultPrevented || event.isComposing || (event.repeat && event.key === ' ')) return;
  handleRovingKeyDown(event, {
    selector: POLL_OPTION,
    owner: POLL_GROUP,
    orientation: 'both',
    activate: 'manual',
  });
}

function Poll(props: CardProps) {
  const { layer, l, locale, state, interactive, own, busy, onVote, accent } = props;
  const { messages } = useMessages(MESSAGE_MEDIA_MESSAGES, locale);
  const options = layer.poll?.options ?? [];
  const voted = state?.voted;
  const revealed = own || (voted !== undefined && !!options[voted]);
  // Don't infer empty tallies from an omitted response, or show another
  // reader's counts before the app confirms this reader's choice.
  const results =
    revealed && state?.counts?.length === options.length
      ? pollPercentages(state.counts)
      : undefined;
  const canVote = interactive && !own && voted === undefined && !!onVote;
  const question = layer.text || l.poll;
  const group = useRef<ComponentRef<typeof View>>(null);
  useRovingTabIndex(
    () => group.current as unknown as Element | null,
    POLL_OPTION,
    () => false,
    POLL_GROUP,
  );
  const roving = useNativeRovingGroup({
    items: () => options.map((_, index) => ({ value: String(index) })),
    value: undefined,
    select: (value) => onVote?.(Number(value)),
    orientation: 'both',
    wrap: true,
    rtl: useIsRtl(),
    disabled: !canVote || busy,
    activation: 'manual',
  });
  return (
    <>
      <Title>{question}</Title>
      <View
        ref={group}
        collapsable={false}
        role={canVote ? 'radiogroup' : undefined}
        accessibilityLabel={canVote ? question : undefined}
        style={styles.options}
        testID="story-poll"
      >
        {options.map((option, index) => {
          const key = `story-poll-option-${index}`;
          const selected = index === voted;
          const percent = results?.[index];
          if (percent !== undefined) {
            const value = formatPercent(percent / 100, locale);
            return (
              <View
                key={key}
                testID={key}
                role="progressbar"
                accessible
                accessibilityLabel={selected ? `${option}, ${messages.yourAnswer}` : option}
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuetext={value}
                accessibilityValue={{ now: percent, min: 0, max: 100, text: value }}
                style={styles.result}
              >
                <View style={styles.line}>
                  <Text numberOfLines={2} style={[styles.option, styles.expand]}>
                    {option}
                  </Text>
                  {selected && <RiCheckLine width={16} height={16} fill={accent} />}
                  <Text style={styles.percent}>{value}</Text>
                </View>
                <View style={styles.rail}>
                  <View
                    style={{
                      height: '100%',
                      width: `${percent}%`,
                      backgroundColor: selected ? accent : quiet,
                    }}
                  />
                </View>
              </View>
            );
          }
          const content = (
            <Text key={key} numberOfLines={2} style={[styles.option, styles.center]}>
              {option}
            </Text>
          );
          return canVote ? (
            <Pressable
              accessible
              key={key}
              testID={key}
              {...roving.itemProps(String(index), !!busy)}
              {...(IS_WEB ? ({ onKeyDown: pollKey } as Record<string, unknown>) : null)}
              role="radio"
              accessibilityLabel={option}
              aria-checked={false}
              aria-disabled={!!busy}
              accessibilityState={{ checked: false, disabled: !!busy }}
              disabled={!!busy}
              onPress={busy ? undefined : () => onVote(index)}
              style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
            >
              {content}
            </Pressable>
          ) : (
            <View key={key} style={[styles.choice, styles.line]}>
              {content}
              {selected && <RiCheckLine width={16} height={16} fill={accent} />}
            </View>
          );
        })}
      </View>
      <Responses {...props} />
    </>
  );
}

function EmojiScale(props: CardProps) {
  const { layer, l, locale, state, interactive, own, busy, onSlide, onSlidingChange, accent } =
    props;
  const [draft, setDraft] = useState<number>();
  const allowed = interactive && !own && state?.value === undefined && !!onSlide;
  const mean = own || state?.value !== undefined ? state?.average : undefined;
  const value = state?.value ?? draft ?? (own ? mean : undefined) ?? 0.15;
  const emoji = layer.slider?.emoji || '😍';
  const title = layer.text || l.slider;
  return (
    <>
      <Title>{layer.text}</Title>
      <View style={styles.slider}>
        <Slider
          testID="story-slider"
          value={value}
          max={1}
          step={0.01}
          keyboardStep={0.05}
          disabled={!allowed || busy}
          showTooltip={false}
          thumbSize={12}
          trackHeight={6}
          minimumTrackTintColor={accent}
          maximumTrackTintColor={wash}
          accessibilityLabel={title}
          formatValue={(v) => formatPercent(v, locale)}
          onValueChange={(next) => {
            if (!allowed || busy) return;
            setDraft(next);
            onSlidingChange?.(true);
          }}
          onSlidingComplete={() => onSlidingChange?.(false)}
        />
        <View pointerEvents="none" aria-hidden style={styles.marks}>
          {mean !== undefined && state?.value !== undefined && (
            <View
              testID="story-slider-average"
              style={[styles.average, { left: `${100 * mean}%` }]}
            />
          )}
          <Text style={[styles.thumb, { left: `${value * 100}%` }]}>{emoji}</Text>
        </View>
      </View>
      {mean !== undefined && (
        <Text style={styles.note}>{l.average(formatPercent(mean, locale))}</Text>
      )}
      {/* A cancelled drag and each keyboard increment also finish a Slider
          gesture. Only an explicit send should consume a one-shot answer. */}
      {allowed && draft !== undefined && (
        <Button
          testID="story-slider-send"
          material="flat"
          style={{ backgroundColor: accent, color: paper }}
          size="sm"
          disabled={busy}
          onPress={() => onSlide(draft)}
        >
          {l.send}
        </Button>
      )}
      <Responses {...props} />
    </>
  );
}

function Countdown(props: CardProps) {
  const { layer, l, locale, interactive, own, state, onRemind, busy, accent } = props;
  const end = Date.parse(layer.countdown?.endsAt ?? '');
  const [now, setNow] = useState(Date.now);
  const parts = storyCountdown(end, now);
  useEffect(() => {
    if (!Number.isFinite(end)) return;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const time = Date.now();
      setNow(time);
      const remaining = storyCountdown(end, time);
      if (remaining) timer = setTimeout(refresh, remaining.next);
    };
    refresh();
    return () => clearTimeout(timer);
  }, [end]);
  const reminded = !!state?.reminded;
  const toggle = reminded ? l.unremind : l.remind;
  return (
    <>
      <Title>{layer.text || l.countdown}</Title>
      {parts ? (
        <View style={styles.clock}>
          {(['days', 'hours', 'minutes'] as const).map((unit) => {
            const value = formatNumber(parts[unit], locale, {
              minimumIntegerDigits: 2,
              useGrouping: false,
            });
            return (
              <View
                key={unit}
                style={styles.unit}
                accessible
                accessibilityLabel={`${value} ${l[unit]}`}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.digits, parts[unit] > 999 && styles.longDigits]}
                >
                  {value}
                </Text>
                <Text numberOfLines={2} style={styles.unitLabel}>
                  {l[unit]}
                </Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={styles.note}>{l.ended}</Text>
      )}
      {parts && !own && interactive && onRemind && (
        <Button
          testID="story-remind"
          appearance="plain"
          material="flat"
          size="sm"
          style={{ color: accent, maxWidth: '100%' }}
          disabled={busy}
          leadingIcon={reminded ? RiCheckLine : RiNotification3Line}
          onPress={() => {
            if (end > Date.now()) onRemind(!reminded);
          }}
        >
          {toggle}
        </Button>
      )}
      <Responses {...props} />
    </>
  );
}

function AddYours(props: CardProps) {
  const { layer, l, accent, interactive, own, onAddYours, busy } = props;
  const kind = layer.addYours?.variant;
  const Icon = kind === 'template' ? RiLayoutGridLine : kind === 'music' ? RiMusic2Line : RiAddLine;
  const song = layer.music ? `${layer.music.title} · ${layer.music.artist}` : layer.subtitle;
  return (
    <>
      <View style={styles.line}>
        <Icon width={16} height={16} fill={accent} />
        <Text style={[styles.eyebrow, { color: accent }]}>{l.addYours}</Text>
      </View>
      <Title>{layer.text}</Title>
      {(kind === 'music' || layer.music) && !!song && (
        <View style={styles.line}>
          <RiMusic2Line width={14} height={14} fill={quiet} />
          <Text style={styles.note} numberOfLines={2}>
            {song}
          </Text>
        </View>
      )}
      <Responses {...props} />
      {!own && interactive && onAddYours ? (
        <Button
          testID="story-add-yours"
          material="flat"
          size="sm"
          style={{ width: '100%', backgroundColor: accent, color: paper }}
          disabled={busy}
          onPress={onAddYours}
        >
          {l.addYours}
        </Button>
      ) : !interactive && !own ? (
        <Text style={[styles.preview, { backgroundColor: accent }]}>{l.addYours}</Text>
      ) : null}
    </>
  );
}

function Question(props: CardProps) {
  const { layer, l, interactive, own, accent, busy, state, onAnswer } = props;
  const answer = layer.question?.answer;
  const title = layer.text || l.question;
  const value = state?.answered ? l.answerSent : l.answer;
  const canAnswer = interactive && !own && answer === undefined && !!onAnswer;
  const content = (
    <>
      <View style={[styles.prompt, { backgroundColor: accent }]}>
        <Text style={[styles.title, { color: paper }]} numberOfLines={3}>
          {title}
        </Text>
      </View>
      <View style={styles.answer}>
        {answer !== undefined ? (
          <Text style={styles.shared} numberOfLines={5}>
            {answer}
          </Text>
        ) : own ? (
          <Responses {...props} />
        ) : (
          <Text style={styles.hint}>{value}</Text>
        )}
      </View>
    </>
  );
  if (!canAnswer) return content;
  return (
    <Pressable
      accessible
      testID="story-question"
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${value}`}
      style={({ pressed }) => pressed && styles.pressed}
      disabled={busy}
      onPress={onAnswer}
    >
      {content}
    </Pressable>
  );
}

export function StoryStickerCard(props: StoryStickerProps) {
  const { layer, interactive, busy, own, onReact, onReveal, testID } = props;
  const { l, locale } = useStickerLabels(props);
  const { accent, link } = useStickerPaint();
  const data = { ...props, l, locale, accent };
  if (layer.kind === 'emoji') {
    const emoji = layer.text;
    if (!emoji) return null;
    const face = <Text style={styles.emoji}>{emoji}</Text>;
    return interactive && !own && onReact ? (
      <Button
        testID="story-react"
        size={88}
        material="flat"
        iconOnly
        style={styles.reaction}
        disabled={busy}
        accessibilityLabel={l.react(emoji)}
        onPress={() => onReact(emoji)}
      >
        {face}
      </Button>
    ) : (
      <View pointerEvents="none" style={styles.reaction}>
        {face}
      </View>
    );
  }
  if (layer.kind === 'reveal') {
    const prompt = layer.text;
    const content = (
      <>
        {!!prompt && (
          <View style={styles.promptPlate}>
            <Text style={styles.revealTitle} numberOfLines={3}>
              {prompt}
            </Text>
          </View>
        )}
        <View style={styles.reveal}>
          <View aria-hidden>
            <RiChat3Line width={18} height={18} fill={link} />
          </View>
          <Text style={[styles.revealAction, { color: link }]}>{l.reveal}</Text>
        </View>
      </>
    );
    return interactive && !own && onReveal ? (
      <Pressable
        accessible
        testID={testID ?? 'story-reveal'}
        accessibilityRole="button"
        disabled={busy}
        onPress={onReveal}
        accessibilityLabel={[prompt, l.reveal].filter(Boolean).join(', ')}
        style={({ pressed }) => [styles.locked, pressed && styles.pressed]}
      >
        {content}
      </Pressable>
    ) : (
      <View pointerEvents="none" style={styles.locked}>
        {content}
      </View>
    );
  }
  return (
    <View
      testID={testID ?? (layer.id ? `story-sticker-${layer.id}` : undefined)}
      pointerEvents={interactive ? 'box-none' : 'none'}
      style={[styles.card, layer.kind === 'question' && styles.question]}
    >
      {layer.kind === 'poll' && <Poll {...data} />}
      {layer.kind === 'question' && <Question {...data} />}
      {layer.kind === 'slider' && <EmojiScale {...data} />}
      {layer.kind === 'countdown' && <Countdown {...data} />}
      {layer.kind === 'add_yours' && <AddYours {...data} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: STORY_STICKER_WIDTH,
    maxWidth: '100%',
    alignItems: 'center',
    padding: 12,
    gap: 8,
    backgroundColor: paper,
    borderRadius: 16,
    overflow: 'hidden',
  },
  title: {
    width: '100%',
    color: ink,
    textAlign: 'center',
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
  },
  note: { fontSize: 13, lineHeight: 17, color: quiet, textAlign: 'center', flexShrink: 1 },
  line: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 4 },
  options: { width: '100%', gap: 8 },
  option: { color: ink, fontWeight: '600', fontSize: 14, lineHeight: 19, flexShrink: 1 },
  center: { textAlign: 'center' },
  expand: { flex: 1, minWidth: 0 },
  choice: {
    backgroundColor: wash,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    minHeight: 36,
    justifyContent: 'center',
  },
  pressed: { opacity: 0.72 },
  result: { width: '100%', gap: 3 },
  rail: { height: 5, backgroundColor: '#e6e6e6', borderRadius: 8, overflow: 'hidden' },
  percent: {
    color: ink,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  question: { padding: 0, gap: 0, alignItems: 'stretch' },
  prompt: { padding: 12 },
  answer: { padding: 12, alignItems: 'center' },
  shared: { color: ink, textAlign: 'center', fontSize: 16, lineHeight: 21, fontWeight: '600' },
  hint: {
    width: '100%',
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 19,
    backgroundColor: wash,
    color: quiet,
    overflow: 'hidden',
    borderRadius: 10,
    padding: 8,
  },
  clock: { width: '100%', flexDirection: 'row', gap: 4 },
  unit: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 5,
    paddingHorizontal: 2,
    backgroundColor: wash,
    borderRadius: 12,
    justifyContent: 'center',
  },
  digits: {
    fontSize: 27,
    lineHeight: 33,
    color: ink,
    fontWeight: '700',
    fontFamily: mono,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  longDigits: { fontSize: 17 },
  unitLabel: { fontSize: 11, lineHeight: 14, color: quiet, textAlign: 'center' },
  eyebrow: { fontSize: 13, lineHeight: 17, fontWeight: '700', flexShrink: 1 },
  preview: {
    width: '100%',
    padding: 7,
    overflow: 'hidden',
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    textAlign: 'center',
    color: paper,
    borderRadius: 24,
  },
  slider: { width: '100%', paddingHorizontal: 9 },
  marks: { position: 'absolute', left: 9, right: 9, top: 0, bottom: 0, justifyContent: 'center' },
  average: {
    position: 'absolute',
    width: 3,
    height: 28,
    marginLeft: -1.5,
    backgroundColor: quiet,
    borderRadius: 2,
  },
  thumb: {
    position: 'absolute',
    marginLeft: -19,
    width: 38,
    fontSize: 28,
    lineHeight: 36,
    textAlign: 'center',
    color: ink,
  },
  reaction: {
    width: 88,
    height: 88,
    backgroundColor: paper,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 48, lineHeight: 60, color: ink },
  locked: { width: STORY_STICKER_WIDTH, maxWidth: '100%', alignItems: 'center', gap: 5 },
  revealTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '500',
    textAlign: 'center',
    color: ink,
  },
  promptPlate: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: paper,
    borderRadius: 12,
  },
  reveal: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: paper,
    borderRadius: 28,
  },
  revealAction: {
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    textAlign: 'center',
  },
});
