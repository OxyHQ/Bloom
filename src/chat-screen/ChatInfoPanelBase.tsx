import { PageHeader } from '../page-header/PageHeader';
import { ScreenScope } from '../layout/screen-scope';
import { ScrollMetricsProvider } from '../layout/scroll-metrics';
import { SurfacePaint } from '../surface/SurfacePaint';
import { StyleSheet } from 'react-native';
import { useSurfaceLayer } from '../surface/use-surface-layer';
import { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
import {
  SurfaceLevelProvider,
  surfaceFillVars,
  useSurfaceLevelValue,
} from '../styles/surface-levels';
import { memo, useMemo, useState } from 'react';
import { View } from 'react-native';
import { BloomImage } from '../image';

import { AvatarPresence } from '../chat-indicators/AvatarPresence';
import { useControllableState } from '../hooks/use-controllable-state';
import { RiCloseLine } from '../icons/remix/RiCloseLine';
import { RiUserAddLine } from '../icons/remix/RiUserAddLine';
import { Search } from '../search';
import { GroupedSection, GroupedSectionItem } from '../grouped-section';
import { Tabs, TabsTrigger } from '../tabs';
import { Text } from '../typography';
import { Badge } from '../badge';
import {
  CHAT_INFO_PANE_WIDTH,
  useChatScreenPaint,
  useResolvedImageSource,
  type ChatScreenPaint,
} from './shared';
import type { ChatInfoAction, ChatInfoPanelProps, ChatMember } from './types';
import { useCommonMessages } from '../locale/common-messages';
import { useMessages } from '../locale/messages';
import { CHAT_SCREEN_MESSAGES } from './messages';

/** Above this the roster gets a search field unless the caller says otherwise. */
const MEMBER_SEARCH_THRESHOLD = 8;

function SectionTitle({ children, paint }: { children: string; paint: ChatScreenPaint }) {
  return (
    <Text
      variant="caption-1-semibold"
      accessibilityRole="header"
      style={{
        color: paint.textSecondary,
        paddingLeft: 16,
        paddingRight: 16,
        paddingBottom: 6,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
      }}
    >
      {children}
    </Text>
  );
}

/**
 * The profile / group panel: who this is, what you can do with them, what you
 * have shared, and the two or three things you will regret doing by accident.
 *
 * ONE COMPONENT, TWO SHAPES. `variant="pane"` is the desktop right-hand column
 * at a fixed `width` with a left hairline; `variant="screen"` is the mobile full
 * page with no frame of its own. Nothing else differs — the same props produce
 * the same sections in the same order, so a responsive app swaps the variant and
 * not the composition.
 *
 * THE SETTINGS BLOCK IS A SLOT, NOT A SCHEMA. A notifications switch owns state,
 * a disappearing-messages row owns a picker, an encryption key owns a
 * verification flow — every one of them needs semantics the panel cannot hold.
 * Compose it from `GroupedSection` / `GroupedSectionItem` (worked example in
 * `docs/chat-screen.mdx`) and hand it in.
 *
 * The SHARED-CONTENT tabs are the same bargain one level up: the panel owns the
 * strip and the selection, each pane's grid comes from the caller.
 *
 * MEMBER SEARCH HAS TWO MODES and they are not the same component. Pass
 * `memberQuery` and the panel filters NOTHING — the caller owns the result set,
 * which is the only correct behaviour once the roster lives on a server. Leave
 * it out and the panel keeps its own query and filters by name.
 */
export function createChatInfoPanel({
  Screen,
  ScreenScrollView,
  Button,
  ListItem,
}: {
  Screen: typeof import('../screen')['Screen'];
  ScreenScrollView: typeof import('../screen')['ScreenScrollView'];
  Button: typeof import('../button')['Button'];
  ListItem: typeof import('../list')['ListItem'];
}) {
  function ActionTile({ action, paint }: { action: ChatInfoAction; paint: ChatScreenPaint }) {
    const Icon = action.icon;
    const negative = action.tone === 'negative';
    // One named control and a visual caption. Keep every icon on the same
    // baseline even when a translation wraps to a second line. Set alignment
    // on the button too, since a native lens host defaults to flex-start.
    return (
      <View style={{ minWidth: 56, flex: 1, alignItems: 'center', gap: 4 }}>
        <Button
          iconOnly
          icon={<Icon width={24} height={24} fill={negative ? paint.destructive : paint.text} />}
          size={52}
          style={{ alignSelf: 'center' }}
          tone={negative ? 'danger' : 'neutral'}
          appearance="subtle"
          accessibilityLabel={action.accessibilityLabel ?? action.label}
          disabled={action.disabled}
          onPress={action.onPress}
          testID={`chat-info-action-${action.key}`}
        />
        <Text
          aria-hidden
          variant="caption-1-medium"
          numberOfLines={2}
          style={{
            textAlign: 'center',
            color: negative ? paint.destructive : paint.text,
            opacity: action.disabled ? 0.5 : 1,
          }}
        >
          {action.label}
        </Text>
      </View>
    );
  }

  function ChatInfoPanelComponent(props: ChatInfoPanelProps) {
    const paint = useChatScreenPaint();
    const { messages } = useMessages(CHAT_SCREEN_MESSAGES);
    const common = useCommonMessages();
    const {
      variant = 'pane',
      width = CHAT_INFO_PANE_WIDTH,
      title = messages.info,
      onClose,
      closeLabel = common.close,
      headerActions,
      cover,
      coverSource,
      coverHeight = 160,
      avatar,
      avatarSource,
      presence,
      avatarSize,
      name,
      handle,
      identityAccessory,
      bio,
      meta,
      actions,
      settings,
      settingsTitle,
      tabs,
      tab,
      onTabChange,
      defaultTab,
      members,
      membersTitle = messages.members,
      onPressMember,
      roleLabels,
      memberSearch,
      memberQuery,
      onMemberQueryChange,
      memberSearchPlaceholder = messages.memberSearch,
      onAddMember,
      addMemberLabel = messages.addMember,
      membersEmptyLabel = messages.noMembers,
      destructiveActions,
      children,
      scrollable = true,
      style,
      contentStyle,
      testID,
    } = props;

    const layer = useSurfaceLayer();
    const parentLevel = useSurfaceLevelValue();
    const rawFill = String(
      StyleSheet.flatten(style)?.backgroundColor ??
        (variant === 'pane' ? layer.fill : layer.parentFill),
    );
    const fill = resolveSurfaceMaterial({
      fill: rawFill,
      parentFill: layer.parentFill,
      parentLevel: layer.parentLevel,
      paint: variant === 'pane',
    }).publishedFill;

    const coverImage = useResolvedImageSource(coverSource, 'large');
    const hasCover = Boolean(cover ?? coverImage);
    const resolvedAvatarSize = avatarSize ?? (hasCover ? 72 : 96);

    const [selectedTab, setSelectedTab] = useControllableState<string>({
      value: tab,
      defaultValue: defaultTab ?? tabs?.[0]?.value ?? '',
      onChange: onTabChange,
    });
    const activeTab = tabs?.find((entry) => entry.value === selectedTab) ?? tabs?.[0];

    // Uncontrolled roster query. Controlled callers filter for themselves.
    const [ownQuery, setOwnQuery] = useState('');
    const controlledQuery = memberQuery !== undefined;
    const query = controlledQuery ? memberQuery : ownQuery;
    const showMemberSearch = memberSearch ?? (members?.length ?? 0) >= MEMBER_SEARCH_THRESHOLD;

    const visibleMembers = useMemo<ChatMember[]>(() => {
      if (!members) return [];
      if (controlledQuery || query.trim() === '') return members;
      const needle = query.trim().toLowerCase();
      return members.filter((member) => member.name.toLowerCase().includes(needle));
    }, [controlledQuery, members, query]);

    const body = (
      <View style={[{ paddingBottom: 24, gap: 20 }, contentStyle]}>
        {/* Identity */}
        <View>
          {hasCover ? (
            <View
              style={{
                height: coverHeight,
                overflow: 'hidden',
                backgroundColor: paint.surfaceSubtle,
              }}
            >
              {cover ??
                (coverImage ? (
                  <BloomImage
                    source={coverImage}
                    contentFit="cover"
                    accessibilityIgnoresInvertColors
                    aria-hidden
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    testID={testID ? `${testID}-cover` : undefined}
                    style={{ width: '100%', height: '100%' }}
                  />
                ) : null)}
            </View>
          ) : null}
          <View
            style={{
              alignItems: 'center',
              gap: 6,
              paddingLeft: 20,
              paddingRight: 20,
              paddingTop: hasCover ? 0 : 12,
              marginTop: hasCover ? -resolvedAvatarSize / 2 : 0,
            }}
          >
            {avatar ?? (
              <AvatarPresence
                source={avatarSource ?? undefined}
                name={name}
                size={resolvedAvatarSize}
                status={presence}
                presenceRingColor={paint.surface}
              />
            )}
            {name ? (
              <Text
                variant="title-1-bold"
                accessibilityRole="header"
                style={{ color: paint.text, textAlign: 'center' }}
              >
                {name}
              </Text>
            ) : null}
            {handle ? (
              <Text
                variant="body-regular"
                style={{ color: paint.textSecondary, textAlign: 'center' }}
              >
                {handle}
              </Text>
            ) : null}
            {identityAccessory}
            {bio ? (
              <Text
                variant="body-regular"
                style={{ color: paint.text, textAlign: 'center', paddingTop: 4 }}
              >
                {bio}
              </Text>
            ) : null}
            {meta ? (
              <Text variant="caption-1-regular" style={{ color: paint.textTertiary }}>
                {meta}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Action row */}
        {actions && actions.length > 0 ? (
          <View
            testID={testID ? `${testID}-actions` : undefined}
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 4,
              alignSelf: 'center',
              width: '100%',
              maxWidth: 452,
              paddingLeft: 16,
              paddingRight: 16,
            }}
          >
            {actions.map((action) => (
              <ActionTile key={action.key} action={action} paint={paint} />
            ))}
          </View>
        ) : null}

        {/* Settings */}
        {settings ? (
          <View testID={testID ? `${testID}-settings` : undefined}>
            {settingsTitle ? <SectionTitle paint={paint}>{settingsTitle}</SectionTitle> : null}
            <View style={{ paddingLeft: 12, paddingRight: 12 }}>{settings}</View>
          </View>
        ) : null}

        {/* Shared content */}
        {tabs && tabs.length > 0 ? (
          <View testID={testID ? `${testID}-tabs` : undefined}>
            <Tabs
              value={activeTab?.value ?? ''}
              onValueChange={setSelectedTab}
              variant="underline"
              style={{ paddingLeft: 12, paddingRight: 12 }}
            >
              {tabs.map((entry) => (
                <TabsTrigger
                  key={entry.value}
                  value={entry.value}
                  label={entry.label}
                  leadingIcon={entry.icon}
                  count={entry.count}
                />
              ))}
            </Tabs>
            <View
              testID={testID ? `${testID}-tab-panel` : undefined}
              style={{ paddingTop: 12, paddingLeft: 12, paddingRight: 12 }}
            >
              {activeTab?.content}
            </View>
          </View>
        ) : null}

        {/* Members */}
        {members ? (
          <View testID={testID ? `${testID}-members` : undefined}>
            <SectionTitle paint={paint}>{membersTitle}</SectionTitle>
            {showMemberSearch ? (
              <View style={{ paddingLeft: 16, paddingRight: 16, paddingBottom: 8 }}>
                <Search
                  value={query}
                  label={memberSearchPlaceholder}
                  onChangeText={controlledQuery ? onMemberQueryChange : setOwnQuery}
                  onClearText={() =>
                    controlledQuery ? onMemberQueryChange?.('') : setOwnQuery('')
                  }
                  testID={testID ? `${testID}-member-search` : undefined}
                />
              </View>
            ) : null}
            {onAddMember ? (
              <ListItem
                label={addMemberLabel}
                title={addMemberLabel}
                onPress={onAddMember}
                testID={testID ? `${testID}-add-member` : undefined}
                leading={
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: paint.accentSubtle,
                    }}
                  >
                    <RiUserAddLine width={20} height={20} fill={paint.accentColor} />
                  </View>
                }
              />
            ) : null}
            {visibleMembers.length === 0 ? (
              <Text
                variant="body-regular"
                testID={testID ? `${testID}-members-empty` : undefined}
                style={{ color: paint.textSecondary, paddingLeft: 16, paddingRight: 16 }}
              >
                {membersEmptyLabel}
              </Text>
            ) : (
              visibleMembers.map((member) => {
                const role =
                  member.role && member.role !== 'member'
                    ? (roleLabels?.[member.role] ?? messages[member.role])
                    : undefined;
                return (
                  <ListItem
                    key={member.id}
                    label={[member.name, role, member.subtitle].filter(Boolean).join(', ')}
                    title={member.name}
                    supporting={member.subtitle}
                    leading={
                      <View pointerEvents="none" aria-hidden>
                        <AvatarPresence
                          source={member.source ?? undefined}
                          name={member.name}
                          size={36}
                          status={member.status}
                          presenceRingColor={fill}
                          presenceLabel=""
                        />
                      </View>
                    }
                    trailing={
                      role ? (
                        <Badge
                          content={role}
                          size="sm"
                          appearance="subtle"
                          testID={`chat-info-member-${member.id}-role`}
                        />
                      ) : undefined
                    }
                    onPress={onPressMember ? () => onPressMember(member) : undefined}
                    testID={`chat-info-member-${member.id}`}
                  />
                );
              })
            )}
          </View>
        ) : null}

        {/* Destructive */}
        {destructiveActions && destructiveActions.length > 0 ? (
          <View
            testID={testID ? `${testID}-destructive` : undefined}
            style={{ paddingLeft: 12, paddingRight: 12 }}
          >
            <GroupedSection variant="filled">
              {destructiveActions.map((action) => (
                <GroupedSectionItem
                  key={action.key}
                  title={action.label}
                  icon={<action.icon width={20} height={20} fill={paint.destructive} />}
                  destructive
                  showChevron={false}
                  disabled={action.disabled}
                  onPress={action.onPress}
                  accessibilityLabel={action.accessibilityLabel ?? action.label}
                />
              ))}
            </GroupedSection>
          </View>
        ) : null}

        {children}
      </View>
    );

    const header = (
      <PageHeader
        title={title}
        safeArea={false}
        sticky={false}
        onBack={null}
        testID={testID ? `${testID}-header` : undefined}
        actions={
          <>
            {headerActions}
            {onClose ? (
              <Button
                iconOnly
                icon={RiCloseLine}
                accessibilityLabel={closeLabel}
                onPress={onClose}
                testID={testID ? `${testID}-close` : undefined}
                tone="neutral"
              />
            ) : null}
          </>
        }
      />
    );

    const frame =
      variant === 'pane'
        ? {
            width,
            height: scrollable ? ('100%' as const) : undefined,
            flexShrink: 0,
            borderLeftWidth: 1,
            borderLeftColor: paint.border,
          }
        : { flexGrow: 1, flexShrink: 1 };

    return (
      <View
        testID={testID}
        style={[
          { minHeight: 0 },
          frame,
          style,
          {
            backgroundColor:
              variant === 'pane' || StyleSheet.flatten(style)?.backgroundColor == null
                ? 'transparent'
                : fill,
            ...surfaceFillVars(fill),
          },
        ]}
      >
        {variant === 'pane' ? (
          <SurfacePaint fill={rawFill} radius={StyleSheet.flatten(style)?.borderRadius ?? 0} />
        ) : null}
        <SurfaceLevelProvider level={variant === 'pane' ? layer.level : parentLevel} fill={fill}>
          {scrollable ? (
            <Screen
              scroll="auto"
              documentScroll={false}
              navigationScope="isolated"
              contentClearance={0}
              header={header}
            >
              <ScreenScrollView
                style={{ flexGrow: 1, flexShrink: 1, minHeight: 0 }}
                contentContainerStyle={{ flexGrow: 1 }}
                testID={testID ? `${testID}-scroll` : undefined}
              >
                {body}
              </ScreenScrollView>
            </Screen>
          ) : (
            <ScreenScope inheritSafeArea>
              <ScrollMetricsProvider>
                {header}
                {body}
              </ScrollMetricsProvider>
            </ScreenScope>
          )}
        </SurfaceLevelProvider>
      </View>
    );
  }

  const ChatInfoPanel = memo(ChatInfoPanelComponent);
  ChatInfoPanel.displayName = 'ChatInfoPanel';
  return ChatInfoPanel;
}
