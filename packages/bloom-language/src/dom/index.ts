// Bloom's DOM runtime (ADR 0004), `@oxy.so/bloom-language/dom`: what `bloomc --renderer dom` output
// imports, the web without React. Each node and modifier is its own export, so an app pays only
// for what it draws; Bloom's glyphs are `/dom/glyphs`, and the React interop host `/dom/react`.
// `bloom build web --renderer dom` bundles the copy embedded in the compiler that emitted the
// page, so the two are always the same release.

export {
  $dom,
  $each,
  $hooked,
  $optionalSlot,
  $react,
  $slot,
  $switch,
  type Child,
  insert,
  mount,
  type Node,
} from './core';
export {
  $env,
  $provide,
  defineEnvironment,
  type EnvironmentKey,
  environmentValues,
} from './environment';
export { $navigate, routeHref } from './navigate';
export { openURLAction } from './open-url';
export { $theme, type PageTheme } from './theme';
export { defineTokens } from './app-tokens';
export { Avatar, type AvatarAccount, type AvatarOptions, type AvatarSource } from './avatar';
export { AvatarGroup, type AvatarGroupItem } from './avatar-group';
export { Search, SecureField, TextField, type TextBinding } from './text-field';
export { Sparkline, type SparklineOptions } from './sparkline';
export { ListItem, type ListText } from './list-item';
export { Item, Menu, Section } from './menu';
export * from './modifiers';
export {
  Admonition,
  Button,
  Checkbox,
  Dialog,
  Divider,
  EdgeScrim,
  Group,
  GroupedSection,
  GroupedSectionItem,
  HStack,
  Icon,
  EmptyState,
  Loading,
  Skeleton,
  SkeletonGroup,
  RawText,
  ScrollArea,
  ScrollView,
  SettingsSection,
  SettingsSelect,
  Spacer,
  Text,
  Toggle,
  VStack,
  ZStack,
} from './nodes';
export { Observable } from './observable';
export { mountScreen } from './screen';
export { AppLayout, mountShell, Panel } from './shell';
export {
  $derive,
  $effect,
  $observe,
  $observed,
  $onChange,
  $r,
  $signal,
  $task,
  $uniqueId,
  $v,
  type Getter,
  type Observation,
  root,
  untrack,
  type Value,
} from './reactive';
