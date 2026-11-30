/**
 * The settings' nodes (Bloom `SettingsModal`), and their host.
 *
 * The host registers here, beside the constructors (chrome-renderer.ts): it
 * loads with them, and an app that makes none of these nodes carries neither.
 */
import { defineControls } from '../controls/draw';
import {
  Node,
  type Child,
  type IconComponent,
  type SettingsGroupView,
  type SettingsItemView,
  type SettingsModalView,
} from '../node';
import { chromeRenderer } from './chrome-renderer';
import { SettingsHost } from './settings-host';

const NO_CHILDREN: readonly Child[] = [];

type Rows<T> = (T | false | null | undefined | readonly T[])[];

defineControls({ settings: chromeRenderer(SettingsHost) });

/**
 * The settings (Bloom `SettingsModal`), over the app while `presented`.
 *
 * ```ts
 * SettingsModal(
 *   SettingsGroup('Account',
 *     SettingsItem('Profile', RiUserLine).content(() => ProfilePage()),
 *     SettingsItem('Sign out', RiLogoutBoxRLine).onPress(signOut),
 *   ),
 * ).presented([open, setOpen])
 * ```
 */
export function SettingsModal(...groups: Rows<SettingsGroupView>): SettingsModalView {
  return new Node('settings', null, groups as Child[]);
}

/** A group of the settings' navigation. */
export function SettingsGroup(label: string, ...items: Rows<SettingsItemView>): SettingsGroupView {
  return new Node('settingsGroup', { label }, items as Child[]);
}

/** A row of the settings' navigation: its label and glyph. */
export function SettingsItem(label: string, icon: IconComponent): SettingsItemView {
  return new Node('settingsItem', { label, icon }, NO_CHILDREN);
}
