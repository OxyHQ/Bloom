import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar } from '../avatar';
import { Button } from '../button';
import { Card } from '../card';
import { useDirectionProps } from '../hooks/use-is-rtl';
import { useContainerWidth } from '../hooks/use-container-width';
import { ComposerAttachmentStrip } from '../chat-composer';
import { useControllableState } from '../hooks/use-controllable-state';
import { RiAttachment2 } from '../icons/remix/RiAttachment2';
import { RiCornerUpLeftLine } from '../icons/remix/RiCornerUpLeftLine';
import { RiGroupLine } from '../icons/remix/RiGroupLine';
import { RiShareForwardLine } from '../icons/remix/RiShareForwardLine';
import { MailStar } from '../mail-list/parts';
import { mailStrings, resolveMailPaint } from '../mail-list/shared';
import { adoptStyleSheet } from '../styles/adopt-style-sheet';
import { BREAKPOINTS } from '../styles/breakpoints';
import { useSurfaceFill } from '../styles/surface-levels';
import { webDataSet } from '../styles/web-data';
import type { WebCssStyle } from '../styles/web-view-style';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { useMessages } from '../locale/messages';
import { MailAddressLine } from './MailAddressLine';
import { MailQuoteToggle } from './MailQuoteToggle';
import {
  MAIL_BODY_INSET,
  MAIL_THREAD_CSS,
  MAIL_THREAD_GEOMETRY,
  MAIL_THREAD_STYLE_ID,
  addressName,
  mailThreadStrings,
  replyLabelsFit,
} from './shared';
import { MAIL_THREAD_MESSAGES } from './messages';
import type { MailMessageProps } from './types';

/**
 * One message in a thread, collapsed or open.
 *
 * COLLAPSED it shows who, the first words, and when. OPEN it grows a
 * full header (the addresses, the full date), the body slot, the trimmed-content
 * toggle, the attachments and the three replies.
 *
 * THE TWO STATES SHARE ONE HEADER ROW, and that is the whole reason the
 * transition does not leave a gap. Both draw the same avatar at the same
 * `paddingVertical` in the same leading column; the only thing that changes is
 * what the text column holds and whether a body is drawn under it. A collapsed
 * state written as its own compact row — its own padding, its own avatar size —
 * is a row that jumps by a few pixels every time it opens, which reads as the
 * list resettling rather than as the message opening.
 *
 * THE BODY IS A SLOT. This family renders no HTML and no rich text; a mail body
 * is markup from a stranger and sanitising it is the app's decision, not a
 * component's. Bloom owns the surrounding frame. The body starts under the
 * name in a wide reading pane and uses both gutters in a narrow pane.
 *
 * ACCESSIBILITY: the disclosure is a `button` carrying `aria-expanded` and the
 * native `accessibilityState.expanded`, named "Expand message: <sender>" so a
 * list of them is not eight identically-named buttons. The star, the overflow
 * slot and the three replies are SIBLINGS of it, never children — a button
 * inside a button is invalid, and the press target would be ambiguous.
 */
export function MailMessage({
  sender,
  to,
  cc,
  date,
  time,
  preview,
  expanded,
  defaultExpanded = false,
  onExpandedChange,
  unread = false,
  starred = false,
  onStarredChange,
  attachments,
  children,
  trimmed,
  onReply,
  onReplyAll,
  onForward,
  menu,
  strings,
  style,
  testID,
}: MailMessageProps) {
  const { messages } = useMessages(MAIL_THREAD_MESSAGES);
  const theme = useTheme();
  const surface = useSurfaceFill();
  useEffect(() => {
    adoptStyleSheet(MAIL_THREAD_STYLE_ID, MAIL_THREAD_CSS);
  }, []);
  const paint = useMemo(() => resolveMailPaint(theme, surface), [theme, surface]);
  const text = useMemo(() => mailThreadStrings(strings, messages), [strings, messages]);
  const rowStrings = useMemo(
    () => mailStrings({ starred: text.starred, star: text.star }),
    [text.star, text.starred],
  );
  const [open, setOpen] = useControllableState<boolean>({
    value: expanded,
    defaultValue: defaultExpanded,
    onChange: onExpandedChange,
  });

  const geo = MAIL_THREAD_GEOMETRY;
  const { width, onLayout } = useContainerWidth();
  const direction = useDirectionProps();
  // A reading pane can be narrow even on a wide desktop. Measure the stable
  // card host so a disclosure keeps the same geometry while it opens.
  const compact = width !== null && width < BREAKPOINTS.sm;
  const bodyStart = compact ? geo.paddingHorizontal : MAIL_BODY_INSET;
  const stacked = open && compact;
  const name = addressName(sender);
  const stamp = open ? (date ?? time) : (time ?? date);
  // The address lines move between the sender column and the body on
  // resize. Keep each disclosure with its message across that move.
  const [showAllTo, setShowAllTo] = useState(false);
  const [showAllCc, setShowAllCc] = useState(false);
  const hasAttachments = (attachments ?? []).length > 0;

  const toggleStyle: WebCssStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
    minHeight: compact ? geo.action : undefined,
    borderRadius: 6,
    '--bloom-mail-ring': paint.accent,
  };

  // A short timestamp and the actions can leave room for only one preview
  // character beside a name. Both lines fit in the compact touch target.
  const senderText = (
    <Text
      variant={unread ? 'body-semibold' : 'body-medium'}
      numberOfLines={stacked ? 2 : 1}
      style={{ color: paint.text, flexShrink: 1, minWidth: 0, maxWidth: compact ? '100%' : '60%' }}
      testID={testID ? `${testID}-sender` : undefined}
    >
      {name}
    </Text>
  );
  const previewText = open ? null : (
    <Text
      variant="body-2-regular"
      numberOfLines={1}
      style={{ color: paint.textTertiary, flex: compact ? undefined : 1, minWidth: 0 }}
      testID={testID ? `${testID}-preview` : undefined}
    >
      {preview}
    </Text>
  );

  const replies = [
    onReply === undefined
      ? null
      : { key: 'reply', label: text.reply, icon: RiCornerUpLeftLine, onPress: onReply },
    onReplyAll === undefined
      ? null
      : { key: 'reply-all', label: text.replyAll, icon: RiGroupLine, onPress: onReplyAll },
    onForward === undefined
      ? null
      : { key: 'forward', label: text.forward, icon: RiShareForwardLine, onPress: onForward },
  ].filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  // Translated reply labels can exceed the baseline even when all three
  // English labels would fit. Remember the labelled width while icon-only,
  // otherwise measuring the smaller icons would immediately undo the switch.
  const actionNames = replies.map((reply) => reply.label).join(', ');
  const [measured, setMeasured] = useState<{ names: string; width: number }>();
  const available = width === null ? null : width - bodyStart - geo.paddingHorizontal;
  const compactReplies =
    !replyLabelsFit(available) ||
    (available !== null && measured?.names === actionNames && measured.width > available);
  const details =
    open && ((stacked && stamp !== undefined) || to?.length || cc?.length) ? (
      <View style={{ gap: 2 }} testID={testID ? `${testID}-details` : undefined}>
        {stacked && stamp !== undefined ? (
          <Text
            variant="caption-1-regular"
            style={{ color: paint.textTertiary }}
            testID={testID ? `${testID}-time` : undefined}
          >
            {stamp}
          </Text>
        ) : null}
        {to?.length ? (
          <MailAddressLine
            label={text.to}
            addresses={to}
            expanded={showAllTo}
            onExpandedChange={setShowAllTo}
            strings={strings}
            testID={testID ? `${testID}-to` : undefined}
          />
        ) : null}
        {cc?.length ? (
          <MailAddressLine
            label={text.cc}
            addresses={cc}
            expanded={showAllCc}
            onExpandedChange={setShowAllCc}
            strings={strings}
            testID={testID ? `${testID}-cc` : undefined}
          />
        ) : null}
      </View>
    ) : null;
  return (
    <Card
      onLayout={onLayout}
      appearance="solid"
      border="none"
      elevation="s"
      radius="panel"
      testID={testID}
      style={[open ? { paddingBottom: geo.paddingVertical } : null, style]}
    >
      <View
        {...direction}
        style={{
          flexDirection: 'row',
          alignItems: open && !compact ? 'flex-start' : 'center',
          paddingTop: geo.paddingVertical,
          paddingBottom: geo.paddingVertical,
          paddingLeft: geo.paddingHorizontal,
          paddingRight: geo.paddingHorizontal,
          gap: geo.gap,
        }}
      >
        <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants">
          <Avatar
            source={sender.avatar ?? null}
            name={name}
            size={geo.avatar}
            testID={testID ? `${testID}-avatar` : undefined}
          />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Pressable
            {...webDataSet({ bloomMailThreadFocusable: '' })}
            role="button"
            accessibilityLabel={`${open ? text.collapse : text.expand}: ${name}`}
            aria-expanded={open}
            accessibilityState={{ expanded: open }}
            onPress={() => setOpen(!open)}
            style={toggleStyle}
            testID={testID ? `${testID}-toggle` : undefined}
          >
            {compact ? (
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                {senderText}
                {previewText}
              </View>
            ) : (
              <>
                {senderText}
                {open ? <View style={{ flex: 1 }} /> : previewText}
              </>
            )}
            {hasAttachments ? (
              <View
                aria-hidden
                importantForAccessibility="no-hide-descendants"
                style={{ flexShrink: 0 }}
                testID={testID ? `${testID}-attachment-marker` : undefined}
              >
                <RiAttachment2 width={geo.glyph} height={geo.glyph} fill={paint.textGraphical} />
              </View>
            ) : null}
            {stamp === undefined || stacked ? null : (
              <Text
                variant="caption-1-regular"
                numberOfLines={1}
                style={{ color: paint.textTertiary, flexShrink: 0, maxWidth: open ? '65%' : '45%' }}
                testID={testID ? `${testID}-time` : undefined}
              >
                {stamp}
              </Text>
            )}
          </Pressable>
          {stacked ? null : details}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 0 }}>
          <MailStar
            starred={starred}
            onStarredChange={onStarredChange}
            size={geo.action}
            glyph={18}
            paint={paint}
            strings={rowStrings}
            testID={testID ? `${testID}-star` : undefined}
          />
          {menu}
        </View>
      </View>

      {open ? (
        <View
          {...direction}
          style={{
            paddingInlineStart: bodyStart,
            paddingInlineEnd: geo.paddingHorizontal,
            minWidth: 0,
            gap: 12,
          }}
          testID={testID ? `${testID}-body` : undefined}
        >
          {stacked ? details : null}
          {children}
          {trimmed === undefined ? null : (
            <MailQuoteToggle strings={strings} testID={testID ? `${testID}-trimmed` : undefined}>
              {trimmed}
            </MailQuoteToggle>
          )}
          {hasAttachments ? (
            <ComposerAttachmentStrip
              // The tile's one line is the NAME: a column of "1.2 MB" says
              // nothing about which file it is. The size travels in the
              // accessible name instead, where it costs no width.
              attachments={(attachments ?? []).map((attachment) => ({
                id: attachment.id,
                name: attachment.name,
                icon: attachment.icon,
              }))}
              openLabel={(tile) => {
                const size = (attachments ?? []).find((entry) => entry.id === tile.id)?.size;
                return size === undefined ? tile.name : `${tile.name} · ${size}`;
              }}
              onOpen={(id) => (attachments ?? []).find((entry) => entry.id === id)?.onPress?.()}
              accessibilityLabel={text.attachments}
              testID={testID ? `${testID}-attachments` : undefined}
            />
          ) : null}
          {replies.length > 0 ? (
            <View
              style={{ alignSelf: 'flex-start' }}
              onLayout={
                compactReplies
                  ? undefined
                  : (event) => {
                      const labelledWidth = Math.ceil(event.nativeEvent.layout.width);
                      if (
                        labelledWidth > 0 &&
                        (measured?.names !== actionNames || measured.width !== labelledWidth)
                      ) {
                        setMeasured({ names: actionNames, width: labelledWidth });
                      }
                    }
              }
              testID={testID ? `${testID}-replies` : undefined}
            >
              <Button.Group accessibilityLabel={actionNames}>
                {replies.map((reply) => (
                  <Button
                    key={reply.key}
                    leadingIcon={reply.icon}
                    iconOnly={compactReplies}
                    accessibilityLabel={reply.label}
                    onPress={reply.onPress}
                    testID={testID ? `${testID}-${reply.key}` : undefined}
                  >
                    {reply.label}
                  </Button>
                ))}
              </Button.Group>
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
