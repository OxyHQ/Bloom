/**
 * The command palette's nodes (Bloom `Command`), and its host.
 *
 * The host registers here, beside the constructors (chrome-renderer.ts): it
 * loads with them, and an app that makes none of these nodes carries neither.
 */
import { defineControls } from '../controls/draw';
import {
  Node,
  type Child,
  type CommandGroupView,
  type CommandItemView,
  type CommandView,
} from '../node';
import { chromeRenderer } from './chrome-renderer';
import { CommandHost } from './command-host';

const NO_CHILDREN: readonly Child[] = [];

type Rows<T> = (T | false | null | undefined | readonly T[])[];

defineControls({ command: chromeRenderer(CommandHost) });

/**
 * The command palette (Bloom `Command`), over the app while `presented`.
 *
 * ```ts
 * Command(
 *   CommandItem('New post').icon(RiQuillPenLine).shortcut('⌘N').onPress(compose),
 *   CommandGroup('Go to', CommandItem('Settings').onPress(navigate('/settings'))),
 * ).presented([open, setOpen])
 * ```
 */
export function Command(...rows: Rows<CommandItemView | CommandGroupView>): CommandView {
  return new Node('command', null, rows as Child[]);
}

/** A command of the palette. */
export function CommandItem(label: string): CommandItemView {
  return new Node('commandItem', { label }, NO_CHILDREN);
}

/** Commands under a title. */
export function CommandGroup(title: string, ...items: Rows<CommandItemView>): CommandGroupView {
  return new Node('commandGroup', { title }, items as Child[]);
}
