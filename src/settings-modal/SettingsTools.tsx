import { IS_WEB } from '../styles/platform';
import { GroupedSection, GroupedSectionItem } from '../grouped-section';
import { ScrollArea } from '../layout/ScrollArea';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { Button } from '../button';
import { ACCENT_TABLE, colorRamp, DANGER_TABLE } from '../button/shared';
import { Chip } from '../chip';
import { Collapsible } from '../collapsible';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../dropdown-menu';
import { RiAddLine } from '../icons/remix/RiAddLine';
import { RiMoreFill } from '../icons/remix/RiMoreFill';
import { useControllableState } from '../hooks/use-controllable-state';
import { useInteractionState } from '../hooks/use-interaction-state';
import { useCommonMessages } from '../locale/common-messages';
import { useMessages } from '../locale/messages';
import { Switch } from '../switch';
import type { SurfaceTransition } from '../motion/types';
import type { Theme } from '../theme/types';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { useSettingsPalette } from './context';
import { SETTINGS_MODAL_MESSAGES, type SettingsModalMessages } from './messages';
import type { SettingsPalette } from './palette';
import { SettingsSection, settingsRingVars } from './SettingsRows';
import type {
  SettingsMcpServer,
  SettingsMenuAction,
  SettingsServerListProps,
  SettingsServerTone,
  SettingsToolsPageProps,
} from './types';
import { useSettingsWebCss } from './web-css';
import { webDataSet } from '../styles/web-data';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

/**
 * The Tools page (`settings/settings-tools.tsx`) — MCP server management:
 *
 *   scopes   gray pill tabs (px 8 py 5, radius 10, body-medium; selected
 *            background/tertiary + text/primary on a thumb that slides 300ms
 *            `cubic-bezier(0.34, 1.2, 0.64, 1)`; hover background/primary/hover),
 *            scrolling sideways with a 4px bleed
 *   auth     one Switch row
 *   servers  rows py 10 pr 10 gap 10, hairline except the last: 32px radius-8
 *            letter tile (body-2-medium) with a 10px status dot ringed 2px in
 *            the card colour at its bottom-left; name (body-medium) + quiet
 *            "Logout" (body-2-regular text/tertiary → text/secondary); summary
 *            line with a 16px up/down chevron that expands the tool chips (caption
 *            chips, 6 apart, 42px indent, 300ms ease-out) — or "Error – Show
 *            Output"; a 28px "…" menu (radius 6, icon/secondary, hover
 *            background/secondary/hover)
 *   new      "New MCP Server" row: 32px background/tertiary tile with a 20px plus
 *   team     empty state: background/secondary radius 16, px 24 py 32, gap 12
 *   sections 24 apart, labels inset 8
 */

/** The tool chips' reveal: height and opacity, 300ms ease-out. */
const TOOLS_REVEAL: SurfaceTransition = { duration: 300, easing: [0, 0, 0.2, 1] };
const THUMB_EASE = Easing.bezier(0.34, 1.2, 0.64, 1);

function defaultServerActions(messages: SettingsModalMessages): SettingsMenuAction[] {
  return [
    { id: 'output', label: messages.tools.showOutput },
    { id: 'refresh', label: messages.tools.refreshTools },
    { id: 'remove', label: messages.tools.removeServer },
  ];
}

/** The tile swatches (`bg-*-200 text-*-700`), from the theme's hues. */
function tileColors(tone: SettingsServerTone, theme: Theme, palette: SettingsPalette) {
  const pair = (color: string, table = ACCENT_TABLE) => {
    const ramp = colorRamp(color, table);
    return { background: ramp[200], foreground: ramp[700] };
  };
  switch (tone) {
    case 'primary':
      return { background: palette.accent[200], foreground: palette.accent[700] };
    case 'secondary':
      return pair(theme.colors.secondary);
    case 'tertiary':
      return pair(theme.colors.tertiary);
    case 'success':
      return pair(theme.colors.success);
    case 'warning':
      return pair(theme.colors.warning);
    case 'error':
      return pair(theme.colors.error, DANGER_TABLE);
    case 'info':
      return pair(theme.colors.info);
    case 'inverse':
      return { background: palette.neutral[950], foreground: '#ffffff' };
    default:
      return { background: palette.tertiary, foreground: palette.textSecondary };
  }
}

/** A chevron-up-down glyph (16px, 1.5 stroke). */
function ChevronUpDown({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
      <Path
        d="M5 9.99934L7.46967 12.469C7.76256 12.7619 8.23744 12.7619 8.53033 12.469L11 9.99934"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <Path
        d="M5 5.99934L7.46967 3.52967C7.76256 3.23678 8.23744 3.23678 8.53033 3.52967L11 5.99934"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
    </Svg>
  );
}

// ---------------------------------------------------------------------------
//  Pieces
// ---------------------------------------------------------------------------

function InlineAction({
  label,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  accessibilityLabel: string;
}) {
  const palette = useSettingsPalette();
  const { state: hovered, onIn: onHoverIn, onOut: onHoverOut } = useInteractionState();
  return (
    <Pressable
      role="button"
      accessibilityLabel={accessibilityLabel}
      {...webDataSet({ bloomSettingsPress: '' })}
      onPress={onPress}
      onHoverIn={onHoverIn}
      onHoverOut={onHoverOut}
      style={styles.inlineAction}
    >
      <Text
        variant="body-2-regular"
        numberOfLines={1}
        style={{ color: hovered ? palette.textSecondary : palette.textTertiary }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function ServerTile({ server }: { server: SettingsMcpServer }) {
  const theme = useTheme();
  const palette = useSettingsPalette();
  const colors = tileColors(server.tone ?? 'neutral', theme, palette);
  const initial = server.initial ?? server.name.charAt(0).toUpperCase();
  return (
    <View style={styles.tileHost}>
      <View style={[styles.tile, { backgroundColor: colors.background }]}>
        <Text variant="body-2-medium" style={{ color: colors.foreground }}>
          {initial}
        </Text>
      </View>
      <View
        aria-hidden
        style={[
          styles.statusDot,
          {
            borderColor: palette.secondary,
            backgroundColor:
              server.status === 'connected' ? palette.success[500] : palette.danger[600],
          },
        ]}
      />
    </View>
  );
}

function ServerMenu({
  server,
  actions,
  onAction,
}: {
  server: SettingsMcpServer;
  actions: SettingsMenuAction[];
  onAction?: (serverId: string, actionId: string) => void;
}) {
  const { messages } = useMessages(SETTINGS_MODAL_MESSAGES);
  const common = useCommonMessages();
  const palette = useSettingsPalette();
  const [open, setOpen] = useState(false);
  const { state: hovered, onIn: onHoverIn, onOut: onHoverOut } = useInteractionState();
  const label = common.labelFor(messages.actions, server.name);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild label={label} style={CENTERED}>
        <Pressable
          role="button"
          accessibilityLabel={label}
          {...webDataSet({ bloomSettingsPress: '' })}
          onHoverIn={onHoverIn}
          onHoverOut={onHoverOut}
          style={[
            styles.menuTrigger,
            { backgroundColor: open || hovered ? palette.secondaryHover : 'transparent' },
          ]}
        >
          <RiMoreFill width={16} height={16} fill={palette.iconSecondary} />
        </Pressable>
      </DropdownMenuTrigger>
      <DropdownMenuContent label={label} align="end" minWidth={180} maxWidth={180}>
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.id}
            leading={
              action.icon ? (
                <action.icon width={18} height={18} fill={palette.iconSecondary} />
              ) : undefined
            }
            onPress={() => onAction?.(server.id, action.id)}
          >
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ServerRow({
  server,
  actions,
  onServerAction,
  onLogout,
  onShowOutput,
  testID,
}: {
  server: SettingsMcpServer;
  actions: SettingsMenuAction[];
  onServerAction?: (serverId: string, actionId: string) => void;
  onLogout?: (serverId: string) => void;
  onShowOutput?: (serverId: string) => void;
  testID?: string;
}) {
  const { messages } = useMessages(SETTINGS_MODAL_MESSAGES);
  const copy = messages.tools;
  const palette = useSettingsPalette();
  const [expanded, setExpanded] = useState(false);
  const {
    state: chevronHovered,
    onIn: onChevronHoverIn,
    onOut: onChevronHoverOut,
  } = useInteractionState();
  const hasTools = server.tools !== undefined && server.tools.length > 0;
  return (
    <View testID={testID} style={styles.serverRow}>
      <View style={styles.serverMain}>
        <ServerTile server={server} />
        <View style={styles.serverText}>
          <View style={styles.serverName}>
            <Text variant="body-medium" numberOfLines={1} style={{ color: palette.text }}>
              {server.name}
            </Text>
            <InlineAction
              label={copy.logout}
              accessibilityLabel={copy.logOutOf(server.name)}
              onPress={() => onLogout?.(server.id)}
            />
          </View>
          {server.status === 'connected' ? (
            <View style={styles.statusLine}>
              <Text
                variant="body-2-regular"
                numberOfLines={1}
                style={[styles.shrink, { color: palette.textSecondary }]}
              >
                {server.summary}
              </Text>
              {hasTools ? (
                <Pressable
                  role="button"
                  accessibilityLabel={
                    expanded ? copy.hideTools(server.name) : copy.showTools(server.name)
                  }
                  aria-expanded={expanded}
                  accessibilityState={{ expanded }}
                  {...webDataSet({ bloomSettingsPress: '' })}
                  onPress={() => setExpanded((v) => !v)}
                  onHoverIn={onChevronHoverIn}
                  onHoverOut={onChevronHoverOut}
                  testID={testID ? `${testID}-expand` : undefined}
                  style={styles.chevron}
                >
                  <ChevronUpDown
                    color={chevronHovered ? palette.iconSecondary : palette.iconTertiary}
                  />
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={styles.statusLine}>
              <Text variant="body-2-regular" style={{ color: palette.textSecondary }}>
                {copy.error}
              </Text>
              <Text variant="body-2-regular" style={{ color: palette.textTertiary }}>
                –
              </Text>
              <InlineAction
                label={copy.showOutputLink}
                accessibilityLabel={copy.showOutputOf(server.name)}
                onPress={() => onShowOutput?.(server.id)}
              />
            </View>
          )}
        </View>
        <ServerMenu server={server} actions={actions} onAction={onServerAction} />
      </View>
      {hasTools ? (
        <Collapsible open={expanded} transition={TOOLS_REVEAL} keepMounted={false}>
          <View style={styles.tools} testID={testID ? `${testID}-tools` : undefined}>
            {server.tools?.map((tool) => (
              <Chip
                key={tool}
                size="sm"
                style={{ backgroundColor: palette.secondary }}
                textStyle={{ color: palette.textSecondary }}
              >
                {tool}
              </Chip>
            ))}
          </View>
        </Collapsible>
      ) : null}
    </View>
  );
}

function NewServerRow({
  label,
  description,
  onPress,
}: {
  label: string;
  description: string;
  onPress?: () => void;
}) {
  const palette = useSettingsPalette();
  const { state: hovered, onIn: onHoverIn, onOut: onHoverOut } = useInteractionState();
  return (
    <Pressable
      role="button"
      accessibilityLabel={label}
      {...webDataSet({ bloomSettingsPress: '', ringInset: '' })}
      onPress={onPress}
      onHoverIn={onHoverIn}
      onHoverOut={onHoverOut}
      style={styles.newRow}
    >
      <View
        style={[
          styles.tile,
          { backgroundColor: hovered ? palette.tertiaryHover : palette.tertiary },
        ]}
      >
        <RiAddLine width={20} height={20} fill={palette.iconSecondary} />
      </View>
      <View style={styles.serverText}>
        <Text variant="body-medium" numberOfLines={1} style={{ color: palette.text }}>
          {label}
        </Text>
        <Text variant="body-2-regular" numberOfLines={1} style={{ color: palette.textSecondary }}>
          {description}
        </Text>
      </View>
    </Pressable>
  );
}

/** A card of MCP server rows, optionally ending in "New MCP Server". */
export function SettingsServerList({
  servers,
  onAddServer,
  addServerLabel,
  addServerDescription,
  actions: actionsProp,
  onServerAction,
  onLogout,
  onShowOutput,
  testID,
}: SettingsServerListProps) {
  const { messages } = useMessages(SETTINGS_MODAL_MESSAGES);
  const actions = actionsProp ?? defaultServerActions(messages);
  return (
    <GroupedSection separator="line" testID={testID}>
      {servers.map((server) => (
        <ServerRow
          key={server.id}
          server={server}
          actions={actions}
          onServerAction={onServerAction}
          onLogout={onLogout}
          onShowOutput={onShowOutput}
          testID={testID ? `${testID}-${server.id}` : undefined}
        />
      ))}
      {onAddServer ? (
        <NewServerRow
          label={addServerLabel ?? messages.tools.newServer}
          description={addServerDescription ?? messages.tools.newServerDescription}
          onPress={onAddServer}
        />
      ) : null}
    </GroupedSection>
  );
}

// ---------------------------------------------------------------------------
//  Scope pills — a gray `PillTabList`
// ---------------------------------------------------------------------------

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function ScopePills({
  scopes,
  value,
  onChange,
}: {
  scopes: SettingsToolsPageProps['scopes'];
  value: string;
  onChange: (id: string) => void;
}) {
  const { messages } = useMessages(SETTINGS_MODAL_MESSAGES);
  const palette = useSettingsPalette();
  const reducedMotion = usePrefersReducedMotion();
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const [hovered, setHovered] = useState<string | null>(null);
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const h = useSharedValue(0);
  const shown = useSharedValue(0);
  const box = boxes[value];

  useEffect(() => {
    if (!box) return;
    const animate = shown.value === 1 && !reducedMotion;
    const cfg = { duration: 300, easing: THUMB_EASE };
    x.value = animate ? withTiming(box.x, cfg) : box.x;
    w.value = animate ? withTiming(box.width, cfg) : box.width;
    h.value = box.height;
    shown.value = 1;
  }, [box, reducedMotion, x, w, h, shown]);

  const thumb = useAnimatedStyle(
    () => ({
      opacity: shown.value,
      width: w.value,
      height: h.value,
      transform: [{ translateX: x.value }],
    }),
    IS_WEB ? [x, w, h, shown] : undefined,
  );

  return (
    <ScrollArea
      horizontal
      showsHorizontalScrollIndicator={false}
      {...webDataSet({ bloomSettingsScroll: '' })}
      style={styles.pillScroller}
      contentContainerStyle={styles.pillList}
    >
      <View
        collapsable={false}
        role="group"
        aria-label={messages.tools.projectScope}
        style={styles.pillRow}
      >
        <Animated.View
          pointerEvents="none"
          style={[styles.pillThumb, { backgroundColor: palette.tertiary }, thumb]}
        />
        {scopes.map((scope) => {
          const selected = scope.id === value;
          return (
            <Pressable
              key={scope.id}
              role="button"
              accessibilityLabel={scope.label}
              aria-pressed={selected}
              accessibilityState={{ selected }}
              {...webDataSet({ bloomSettingsPress: '' })}
              onPress={() => onChange(scope.id)}
              onHoverIn={() => setHovered(scope.id)}
              onHoverOut={() => setHovered((cur) => (cur === scope.id ? null : cur))}
              onLayout={(event) => {
                const { x: bx, y, width, height } = event.nativeEvent.layout;
                setBoxes((prev) => ({ ...prev, [scope.id]: { x: bx, y, width, height } }));
              }}
              style={[
                styles.pill,
                {
                  backgroundColor:
                    !selected && hovered === scope.id ? palette.primaryHover : 'transparent',
                },
              ]}
            >
              <Text
                variant="body-medium"
                numberOfLines={1}
                style={{ color: selected ? palette.text : palette.textSecondary }}
              >
                {scope.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollArea>
  );
}

// ---------------------------------------------------------------------------
//  Page
// ---------------------------------------------------------------------------

export function SettingsToolsPage({
  scopes,
  scope: scopeProp,
  defaultScope,
  onScopeChange,
  waitForAuthentication,
  onWaitForAuthenticationChange,
  teamServers = [],
  onManageTeam,
  onConfigureTeam,
  pluginServers,
  onAddServer,
  serverActions,
  onServerAction,
  onLogout,
  onShowOutput,
  style,
  testID,
}: SettingsToolsPageProps) {
  const { messages } = useMessages(SETTINGS_MODAL_MESSAGES);
  const copy = messages.tools;
  useSettingsWebCss();
  const palette = useSettingsPalette();
  const [scopeId, setScopeId] = useControllableState<string>({
    value: scopeProp,
    defaultValue: defaultScope ?? scopes[0]?.id ?? '',
    onChange: onScopeChange,
  });
  const scope = scopes.find((s) => s.id === scopeId) ?? scopes[0];
  const listProps = { actions: serverActions, onServerAction, onLogout, onShowOutput };

  return (
    <View testID={testID} style={[styles.page, settingsRingVars(palette), style]}>
      {scopes.length > 0 ? (
        <ScopePills scopes={scopes} value={scope?.id ?? ''} onChange={setScopeId} />
      ) : null}

      <SettingsSection label={copy.authentication} inset={8}>
        <GroupedSection separator="line">
          <GroupedSectionItem
            title={copy.waitForAuth}
            description={copy.waitForAuthDescription}
            wrapControl
            rightElement={
              <Switch
                checked={waitForAuthentication}
                onCheckedChange={onWaitForAuthenticationChange}
                accessibilityLabel={copy.waitForAuthSwitch}
              />
            }
          />
        </GroupedSection>
      </SettingsSection>

      {scope ? (
        <SettingsSection
          label={copy.scopeServers(scope.label)}
          description={copy.scopeServersDescription(scope.label)}
          inset={8}
        >
          <SettingsServerList
            servers={scope.servers}
            onAddServer={onAddServer ?? NOOP}
            testID={testID ? `${testID}-scope` : undefined}
            {...listProps}
          />
        </SettingsSection>
      ) : null}

      <SettingsSection
        label={copy.teamServers}
        description={copy.teamServersDescription}
        inset={8}
        action={
          <Button size="sm" onPress={onManageTeam} appearance="subtle" tone="neutral">
            {copy.manage}
          </Button>
        }
      >
        {teamServers.length > 0 ? (
          <SettingsServerList servers={teamServers} {...listProps} />
        ) : (
          <View style={[styles.empty, { backgroundColor: palette.secondary }]}>
            <View style={styles.emptyText}>
              <Text variant="body-medium" style={[styles.center, { color: palette.text }]}>
                {copy.noTeamServers}
              </Text>
              <Text
                variant="body-2-regular"
                style={[styles.center, styles.emptyBody, { color: palette.textSecondary }]}
              >
                {copy.noTeamServersBody}
              </Text>
            </View>
            <Button size="sm" onPress={onConfigureTeam} appearance="subtle" tone="neutral">
              {copy.configureTeam}
            </Button>
          </View>
        )}
      </SettingsSection>

      {pluginServers && pluginServers.length > 0 ? (
        <SettingsSection label={copy.pluginServers} inset={8}>
          <SettingsServerList servers={pluginServers} {...listProps} />
        </SettingsSection>
      ) : null}
    </View>
  );
}

function NOOP() {}

const styles = StyleSheet.create({
  page: {
    width: '100%',
    gap: 24,
  },
  pillScroller: {
    marginLeft: -4,
    marginRight: -4,
    flexGrow: 0,
  },
  pillList: {
    paddingLeft: 4,
    paddingRight: 4,
  },
  pillRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pillThumb: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderRadius: 10,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 8,
    paddingRight: 8,
    paddingTop: 5,
    paddingBottom: 5,
    borderRadius: 10,
    flexShrink: 0,
  },
  inlineAction: {
    borderRadius: 4,
  },
  tileHost: {
    position: 'relative',
    width: 32,
    height: 32,
    flexShrink: 0,
  },
  tile: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  statusDot: {
    position: 'absolute',
    // `-bottom-0.5 -left-0.5` for the 10px dot, minus its 2px ring.
    bottom: -4,
    left: -4,
    width: 14,
    height: 14,
    borderRadius: 9999,
    borderWidth: 2,
  },
  serverRow: {
    paddingLeft: 16,
    paddingTop: 10,
    paddingBottom: 10,
    paddingRight: 10,
  },
  serverMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  serverText: {
    flex: 1,
    minWidth: 0,
  },
  serverName: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  statusLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  shrink: {
    flexShrink: 1,
  },
  chevron: {
    width: 16,
    height: 16,
    borderRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  menuTrigger: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  tools: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 8,
    paddingLeft: 42,
  },
  newRow: {
    paddingLeft: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    paddingTop: 10,
    paddingBottom: 10,
    paddingRight: 10,
  },
  empty: {
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    paddingLeft: 24,
    paddingRight: 24,
    paddingTop: 32,
    paddingBottom: 32,
  },
  emptyText: {
    alignItems: 'center',
    gap: 4,
  },
  emptyBody: {
    maxWidth: 360,
  },
  center: {
    textAlign: 'center',
  },
});

/** Trigger slots default to `alignSelf: flex-start`; these sit centred in their row. */
const CENTERED = { alignSelf: 'center' } as const;
