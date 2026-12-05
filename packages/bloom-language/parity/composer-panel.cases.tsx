import {
  COMPOSER_PANEL_ADD_MENU,
  COMPOSER_PANEL_PERMISSIONS,
  Composer,
  ComposerPanel,
  ComposerPanelStatusTab,
  ComposerPill,
} from '@oxy.so/bloom/composer-panel';
import { Text } from '@oxy.so/bloom/typography';

import * as L from '../src/__tests__/support/language.generated';
import { toElement } from '../src/render';
import { hold, type ParityCase } from './support/cases';

const set = () => {};
const PROVIDERS = [
  {
    id: 'oxy',
    name: 'Oxy',
    models: [
      { id: 'fast', name: 'Fast' },
      { id: 'deep', name: 'Deep' },
    ],
  },
];
const ATTACHMENTS = [
  { id: 'a', name: 'plan.pdf', kind: 'document' as const, progress: 0.5 },
  { id: 'b', name: 'data.csv', kind: 'spreadsheet' as const, error: 'Too large' },
];
const VOICE = ['idle', 'recording', 'transcribing'] as const;

const panels: ParityCase[] = [
  {
    name: 'ComposerPanel',
    language: () => toElement(L.ComposerPanel(['', set])),
    bloom: () => <ComposerPanel value="" onValueChange={set} />,
  },
  {
    name: 'ComposerPanel with a prompt, menus and models',
    language: () =>
      toElement(
        L.ComposerPanel(['Plan the trip', set], {
          onSubmit: set,
          placeholder: 'Ask anything',
          permissions: COMPOSER_PANEL_PERMISSIONS,
          addMenu: COMPOSER_PANEL_ADD_MENU,
          providers: PROVIDERS,
          showVoice: true,
        })
          .model(['deep', hold])
          .effort([2, hold]),
      ),
    bloom: () => (
      <ComposerPanel
        onModelChange={hold}
        onEffortChange={hold}
        value="Plan the trip"
        onValueChange={set}
        onSubmit={set}
        placeholder="Ask anything"
        permissions={COMPOSER_PANEL_PERMISSIONS}
        addMenu={COMPOSER_PANEL_ADD_MENU}
        providers={PROVIDERS}
        model="deep"
        effort={2}
        showVoice
      />
    ),
  },
  {
    name: 'ComposerPanel busy, with attachments and a status',
    language: () =>
      toElement(
        L.ComposerPanel(['', set], {
          busy: true,
          onStop: set,
          attachments: ATTACHMENTS,
          onRemoveAttachment: set,
          status: L.Text('Working…'),
        }),
      ),
    bloom: () => (
      <ComposerPanel
        value=""
        onValueChange={set}
        busy
        onStop={set}
        attachments={ATTACHMENTS}
        onRemoveAttachment={set}
        status={<Text>Working…</Text>}
      />
    ),
  },
  {
    name: 'ComposerPanel disabled',
    language: () => toElement(L.ComposerPanel(['', set]).disabled()),
    bloom: () => <ComposerPanel value="" onValueChange={set} disabled />,
  },
  ...VOICE.map((voiceState) => ({
    name: `ComposerPanel voice ${voiceState}`,
    language: () =>
      toElement(L.ComposerPanel(['', set], { showVoice: true }).voiceState([voiceState, hold])),
    bloom: () => (
      <ComposerPanel
        onVoiceStateChange={hold}
        value=""
        onValueChange={set}
        showVoice
        voiceState={voiceState}
      />
    ),
  })),
];

const pills: ParityCase[] = [
  {
    name: 'ComposerPill',
    language: () => toElement(L.ComposerPill(['', set])),
    bloom: () => <ComposerPill value="" onValueChange={set} />,
  },
  {
    name: 'ComposerPill with a prompt, models and an error',
    language: () =>
      toElement(
        L.ComposerPill(['Summarise', set], {
          onSubmit: set,
          models: ['Fast', 'Deep'],
          permissions: COMPOSER_PANEL_PERMISSIONS,
          error: 'Could not send',
          maxLines: 4,
        }).model(['Fast', hold]),
      ),
    bloom: () => (
      <ComposerPill
        onModelChange={hold}
        value="Summarise"
        onValueChange={set}
        onSubmit={set}
        models={['Fast', 'Deep']}
        model="Fast"
        permissions={COMPOSER_PANEL_PERMISSIONS}
        error="Could not send"
        maxLines={4}
      />
    ),
  },
  {
    name: 'ComposerPill without its surface, frosted, disabled',
    language: () => toElement(L.ComposerPill(['', set]).surface(false).frosted().disabled()),
    bloom: () => <ComposerPill value="" onValueChange={set} frosted surface={false} disabled />,
  },
  ...VOICE.map((voiceState) => ({
    name: `ComposerPill voice ${voiceState}, busy`,
    language: () =>
      toElement(
        L.ComposerPill(['', set], { showVoice: true, busy: true }).voiceState([voiceState, hold]),
      ),
    bloom: () => (
      <ComposerPill
        onVoiceStateChange={hold}
        value=""
        onValueChange={set}
        showVoice
        voiceState={voiceState}
        busy
      />
    ),
  })),
  {
    name: 'ComposerPanelStatusTab',
    language: () =>
      toElement(L.ComposerPanelStatusTab({ branch: 'main', project: 'bloom', context: 42 })),
    bloom: () => <ComposerPanelStatusTab branch="main" project="bloom" context={42} />,
  },
];

export const COMPOSER_PANEL_CASES: ParityCase[] = [
  {
    name: 'Composer defaults to the chat layout and keeps a fixed-height editable draft',
    language: () => toElement(L.Composer(['First\nNext', set], { maxLines: 5 }).autoGrow(false)),
    bloom: () => (
      <Composer value={'First\nNext'} onValueChange={set} autoGrow={false} maxLines={5} />
    ),
  },
  {
    name: 'Composer can put the same controls in an expanding pill',
    language: () =>
      toElement(
        L.Composer(['Draft', set], { layout: 'pill', maxLines: 4, autoGrow: false }).autoGrow(true),
      ),
    bloom: () => <Composer value="Draft" onValueChange={set} layout="pill" autoGrow maxLines={4} />,
  },
  ...panels,
  ...pills,
];
