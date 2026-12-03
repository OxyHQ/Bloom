import { useBloomAppearance } from '../appearance';
import { useSurfaceFill } from '../styles/surface-levels';
import { useCardFill } from '../card/use-card-fill';
import type { Surface as SurfaceComponent } from '../surface';
import type { ScrollArea as ScrollAreaComponent } from '../layout/ScrollArea';
/**
 * The quick reaction bar: six glyphs and a "+" that hands over to the full
 * `EmojiPicker`. It is its own part rather than a mode of the picker because it
 * is shown in a different place (over a message, above its menu) and must stay
 * one row tall at 390px.
 */
import { type ComponentRef, type KeyboardEvent, useCallback, useRef } from 'react';
import { applyRovingTabIndex, handleRovingKeyDown, useRovingTabIndex } from '../hooks/roving-focus';
import { IS_WEB } from '../styles/platform';
import { dataHook } from '../styles/data-hook';
import { useWindowDimensions, View } from 'react-native';
import type * as PopoverParts from '../popover';
import { useTouchInput } from '../styles/pointer';
import { useControllableState } from '../hooks/use-controllable-state';

import type { Button as ButtonComponent } from '../button';
import { RiAddLine } from '../icons/remix/RiAddLine';
import type { WebCssStyle } from '../styles/web-view-style';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { REACTION_PICKER_EMOJIS, resolveChatComposerPalette } from './shared';
import type { ReactionPickerProps } from './types';
import { useChatComposerWebCss } from './web-hooks';
import { useMessages } from '../locale/messages';
import { CHAT_COMPOSER_MESSAGES } from './messages';

const TOOLBAR = '[data-bloom-reaction-picker]';
const BUTTON = 'button, [role="button"]';
const isSelected = (button: HTMLElement) => button.getAttribute('aria-pressed') === 'true';

function moveAround(event: KeyboardEvent<HTMLElement>) {
  handleRovingKeyDown(event, {
    selector: BUTTON,
    owner: TOOLBAR,
    orientation: 'horizontal',
    activate: 'manual',
  });
}

/** Platform dependencies are bound once; shared rendering adds no wrapper. */
export function createReactionPicker({
  Surface,
  ScrollArea,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
}: {
  Surface: typeof SurfaceComponent;
  ScrollArea: typeof ScrollAreaComponent;
  Button: typeof ButtonComponent;
  Popover: typeof PopoverParts.Popover;
  PopoverContent: typeof PopoverParts.PopoverContent;
  PopoverTrigger: typeof PopoverParts.PopoverTrigger;
}) {
  const BOX = { sm: 30, md: 36 } as const;
  const GLYPH = { sm: 'title-3-regular', md: 'title-2-regular' } as const;

  const padding = 4,
    gap = 2;

  function ReactionBar({
    anchored = false,
    emojis = REACTION_PICKER_EMOJIS,
    selected,
    onSelectEmoji,
    onMorePress,
    moreLabel: moreLabelProp,
    size: sizeProp,
    surface = true,
    style,
    testID,
    accessibilityLabel: accessibilityLabelProp,
    emojiLabel,
  }: ReactionPickerProps & { anchored?: boolean }) {
    const { size: inheritedSize } = useBloomAppearance(
      { size: sizeProp },
      { size: 'md', tone: 'neutral' },
    );
    const size = inheritedSize === 'xs' || inheritedSize === 'sm' ? 'sm' : 'md';

    const theme = useTheme();
    const raisedFill = useCardFill(style);
    const parentFill = useSurfaceFill();
    const palette = resolveChatComposerPalette(theme, surface ? raisedFill : parentFill);
    const { messages } = useMessages(CHAT_COMPOSER_MESSAGES);
    const moreLabel = moreLabelProp ?? messages.moreReactions;
    const accessibilityLabel = accessibilityLabelProp ?? messages.quickReactions;
    useChatComposerWebCss();
    const touch = useTouchInput();
    const viewport = useWindowDimensions();
    const box = anchored && touch ? Math.max(44, BOX[size]) : BOX[size];

    const toolbarRef = useRef<Element | null>(null);
    const attachToolbar = useCallback(
      (node: ComponentRef<typeof View> | null) => {
        if (!IS_WEB) return;
        const el = node as unknown as HTMLElement | null;
        toolbarRef.current = el;
        if (anchored && el) {
          applyRovingTabIndex(el, BUTTON, isSelected, TOOLBAR);
          const first =
            el.querySelector<HTMLElement>('[aria-pressed="true"]') ??
            el.querySelector<HTMLElement>(BUTTON);
          first?.focus({ preventScroll: true });
        }
      },
      [anchored],
    );
    useRovingTabIndex(() => toolbarRef.current, BUTTON, isSelected, TOOLBAR);
    const Container = surface && !anchored ? Surface : View;
    const bar: WebCssStyle = {
      flexDirection: 'row',
      alignItems: 'center',
      gap,
      alignSelf: 'flex-start',
      borderRadius: 9999,
      paddingLeft: padding,
      paddingRight: padding,
      paddingTop: padding,
      paddingBottom: padding,
      '--bloom-chat-composer-ring': palette.focusRing,
    };

    // Longhand padding: React Native ranks a longhand above the `padding`
    // shorthand whatever the order, so Button's own 8dp `paddingLeft/Right`
    // beat `padding: 0` and left a 14dp slot in a 30dp cell. Every emoji in
    // the message menu's reaction bar was cut in half on Android.
    const cell: WebCssStyle = {
      width: box,
      height: box,
      minWidth: box,
      minHeight: box,
      flexShrink: 0,
      paddingLeft: 0,
      paddingRight: 0,
      paddingTop: 0,
      paddingBottom: 0,
      borderRadius: 9999,
    };

    const strip = (
      <Container
        collapsable={false}
        ref={attachToolbar}
        role="toolbar"
        {...dataHook('bloomReactionPicker')}
        accessibilityLabel={accessibilityLabel}
        style={[bar, style]}
        testID={testID}
      >
        {emojis.map((emoji) => {
          const active = selected === emoji;
          return (
            <Button
              key={emoji}
              appearance="plain"
              tone={active ? 'accent' : 'neutral'}
              accessibilityLabel={emojiLabel ? emojiLabel(emoji) : emoji}
              pressed={active}
              onKeyDown={IS_WEB ? moveAround : undefined}
              onPress={() => onSelectEmoji?.(emoji)}
              style={cell}
              testID={testID ? `${testID}-${emoji}` : undefined}
            >
              <Text variant={GLYPH[size]}>{emoji}</Text>
            </Button>
          );
        })}
        {onMorePress ? (
          <Button
            appearance="subtle"
            tone="neutral"
            accessibilityLabel={moreLabel}
            onKeyDown={IS_WEB ? moveAround : undefined}
            onPress={onMorePress}
            iconOnly
            icon={RiAddLine}
            iconSize={18}
            style={cell}
            testID={testID ? `${testID}-more` : undefined}
          />
        ) : null}
      </Container>
    );
    if (!anchored) return strip;

    // FloatingPanel's default 266px menu would leave a blank tail after a short strip.
    // The panel supplies the only border and material; a long catalogue scrolls horizontally.
    const count = emojis.length + Number(!!onMorePress);
    const width = count * box + Math.max(0, count - 1) * gap + padding * 2 + 2;
    const available = Math.max(0, viewport.width - 16);
    return (
      <PopoverContent
        label={accessibilityLabel}
        side="top"
        minWidth={0}
        maxWidth={available}
        style={{
          width: Math.min(available, width),
          borderRadius: 9999,
          paddingTop: 0,
          paddingBottom: 0,
          paddingLeft: 0,
          paddingRight: 0,
        }}
        testID={testID ? `${testID}-popup` : undefined}
      >
        {width > available ? (
          <ScrollArea horizontal scrollbar="never" keyboardShouldPersistTaps="handled">
            {strip}
          </ScrollArea>
        ) : (
          strip
        )}
      </PopoverContent>
    );
  }

  function AnchoredPicker({
    trigger,
    triggerLabel,
    open,
    defaultOpen = false,
    onOpenChange,
    onSelectEmoji,
    onMorePress,
    ...props
  }: ReactionPickerProps) {
    const [shown, setShown] = useControllableState({
      value: open,
      defaultValue: defaultOpen,
      onChange: onOpenChange,
    });
    return (
      <Popover open={shown} onOpenChange={setShown}>
        <PopoverTrigger asChild label={triggerLabel}>
          {trigger}
        </PopoverTrigger>
        {shown ? (
          <ReactionBar
            {...props}
            anchored
            surface={false}
            onSelectEmoji={(emoji) => {
              setShown(false);
              onSelectEmoji?.(emoji);
            }}
            onMorePress={
              onMorePress &&
              (() => {
                setShown(false);
                onMorePress();
              })
            }
          />
        ) : null}
      </Popover>
    );
  }

  return function ReactionPicker(props: ReactionPickerProps) {
    return props.trigger ? <AnchoredPicker {...props} /> : <ReactionBar {...props} />;
  };
}
